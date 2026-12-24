#!/usr/bin/env node
/**
 * Mock API Server
 * Dynamic Express server that automatically discovers and serves OpenAPI specifications
 */

import http from 'http';
import { execSync, spawn } from 'child_process';
import { realpathSync, openSync, statSync, readFileSync, existsSync } from 'fs';
import { load as loadYaml } from 'js-yaml';
import { resolve, dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { performSetup } from '../src/setup.js';
import { createMemoryStore } from '../src/stores/memory-store.js';
import { createSqliteStore } from '../src/stores/sqlite-store.js';
import { createDispatcher } from '../src/http/route-table.js';
import { tokenVerifier } from '../src/http/verify-token.js';
import { routingFromDocument } from '../src/routing.js';
import { discover, load, extract } from '@codeforamerica/blueprint-core';
import { createNodeServer } from '../src/http/node-server.js';
import { assembleServer } from '../src/assemble-server.js';
import { createInstance } from '../src/instance.js';

const HOST = process.env.MOCK_SERVER_HOST || 'localhost';
const PORT = parseInt(process.env.MOCK_SERVER_PORT || '1080', 10);

/**
 * The routing a release carries, when the server runs one release: its
 * config/routing.yaml, in the folder its manifest names (blueprint-release).
 *
 * @param {string[]} specDirs
 * @returns {string|null}
 */
function releaseRouting(specDirs) {
  if (specDirs.length !== 1) return null;
  const manifestPath = join(specDirs[0], '.blueprint/manifest.yaml');
  if (!existsSync(manifestPath)) return null;
  const { config } = loadYaml(readFileSync(manifestPath, 'utf8')) ?? {};
  const file = config ? join(specDirs[0], config, 'routing.yaml') : null;
  return file && existsSync(file) ? file : null;
}

function showHelp() {
  console.log(`
Mock API Server

Serves a release of the contracts: their APIs, actions and events.

Usage:
  blueprint-mock --spec=<path> [options]

Options:
  --spec=<path>     A release (blueprint-release) or a contracts.json
                    artifact from blueprint-bundle-contracts
                    (required; repeatable)
  --seed=<dir>      Also load the *-mock-data.yaml files under this directory
                    (a release's own are always loaded)
  --store=<kind>    Where resources are held: sqlite (default) or memory
                    sqlite keeps one .db file per collection, which can be
                    inspected with the sqlite3 CLI. memory
                    holds nothing after the process exits — faster, and the same
                    store the browser build uses. Note that --detach --store=memory
                    gives a background server whose data disappears with it.
                    Override with MOCK_STORE env var
  --routing=<file>  YAML or JSON listing domains, APIs and operations a real
                    service, or a module of handlers, answers instead of
                    the mock, and the events its state machines receive. See
                    blueprint-core's schemas/routing-schema.yaml. Without it,
                    a release's own routing, which blueprint-release puts in
                    its config/routing.yaml, when it has one
  --detach          Start server in the background (logs to mock-server.log)
  --log=<path>      Log file or directory for --detach output (default:
                    mock-server.log beside --spec)
  --stop            Stop whatever is listening on the mock's port
  -h, --help        Show this help message

Environment:
  MOCK_SERVER_HOST    Host to bind to (default: localhost)
  MOCK_SERVER_PORT    Port to listen on (default: 1080)
  MOCK_STORE          sqlite | memory (takes precedence over --store)

Examples:
  blueprint-mock --spec=./release/local
  blueprint-mock --spec=./release/local --store=memory --detach
  blueprint-mock --spec=contracts.json
`);
}

function parseSpecDirs() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    showHelp();
    process.exit(0);
  }

  // Check for unknown arguments
  const unknown = args.filter(a =>
    a !== '--help' && a !== '-h' &&
    a !== '--detach' && a !== '--stop' &&
    !a.startsWith('--spec=') && !a.startsWith('--seed=') &&
    !a.startsWith('--log=') && !a.startsWith('--store=') &&
    !a.startsWith('--routing=')
  );
  if (unknown.length > 0) {
    console.error(`Error: Unknown argument(s): ${unknown.join(', ')}`);
    process.exit(1);
  }

  const specDirs = args
    .filter(a => a.startsWith('--spec='))
    .map(a => resolve(a.split('=')[1]));
  // No default. The previous fallback pointed at packages/contracts, which was
  // renamed long ago, so omitting --spec failed later and obscurely with an
  // empty contract set rather than saying what was missing.
  if (specDirs.length === 0) {
    console.error('Error: --spec=<path> is required (a release, or a contracts.json artifact)');
    process.exit(1);
  }

  const seedArg = args.find(a => a.startsWith('--seed='));
  const seedDir = seedArg ? resolve(seedArg.split('=')[1]) : null;


  // Routing is per-environment, so it is read from outside the contract set
  // rather than declared in it (#283): the file given, or else the one a
  // release carries in its config, as the Twelve-Factor App's release is the
  // build and its environment's config. The file is loaded here; the server
  // itself takes data, because it also runs in a browser.
  const routingArg = args.find(a => a.startsWith('--routing='));
  const routingPath = routingArg ? resolve(routingArg.split('=')[1]) : releaseRouting(specDirs);
  let routing = [];
  if (routingPath) {
    let parsed;
    try {
      const text = readFileSync(routingPath, 'utf8');
      parsed = routingPath.endsWith('.json') ? JSON.parse(text) : loadYaml(text);
    } catch (err) {
      console.error(`Error: could not read the routing ${routingPath}: ${err.message}`);
      process.exit(1);
    }
    try {
      // A handler's module is named relative to the file; it's imported when the server starts.
      routing = routingFromDocument(parsed).map((entry) => (typeof entry.handler === 'string'
        ? { ...entry, handler: resolve(dirname(routingPath), entry.handler) }
        : entry));
    } catch (err) {
      console.error(`Error: the routing ${routingPath} is not valid:\n${err.message}`);
      process.exit(1);
    }
  }

  const storeArg = args.find(a => a.startsWith('--store='));
  const storeKind = process.env.MOCK_STORE || (storeArg ? storeArg.split('=')[1] : 'sqlite');
  if (storeKind !== 'sqlite' && storeKind !== 'memory') {
    console.error(`Error: --store must be 'sqlite' or 'memory', got '${storeKind}'`);
    process.exit(1);
  }

  return { specDirs, seedDir, storeKind, routing };
}

let httpServer = null;
/** The store this process is using; closed on shutdown. */
let store = null;

/**
 * Whether a `--spec` value names a contracts artifact rather than a directory.
 *
 * One JSON file instead of a tree: `blueprint-bundle-contracts` writes it, and
 * booting from it skips the walk entirely — the server gets exactly the
 * documents the artifact was built from rather than whatever is on disk now.
 * The same file a browser boots from (#448).
 *
 * @param {string} value
 * @returns {boolean}
 */
function isArtifactPath(value) {
  return typeof value === 'string' && value.endsWith('.json');
}

/**
 * The documents inside a contracts artifact, and the manifest of the build
 * they come from.
 *
 * Reading and parsing is this command's job; rebuilding the documents is
 * core's, through `extract(artifact, 'docs')`, which also checks the version
 * and shape and puts back the methods JSON could not carry.
 *
 * @param {string} path
 * @returns {{ docs: import('@codeforamerica/blueprint-core').Doc[], manifest: object }}
 */
function contractsFromArtifactFile(path) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`Could not read contracts artifact ${path}: ${error.message}`);
  }
  return { docs: extract(parsed, 'docs'), manifest: parsed.manifest };
}

/**
 * Start the mock server
 * @param {string[]|null} specDirs - Spec directories to load. Defaults to parseSpecDirs() (from process.argv).
 * @param {Array|null} routing - Domains, APIs and operations a real service answers (#283, #520). Parsed from --routing.
 * @param {string|null} seedDir - Directory containing seed data files. Defaults to each specDir.
 * @param {'sqlite'|'memory'|null} storeKind - Where resources are held. Defaults to
 *   --store / MOCK_STORE, and to sqlite when neither is given.
 */
/**
 * Routing with each handler module a file names imported, so a route gets
 * its handlers from it. A module that can't be imported stops the server,
 * naming it.
 *
 * @param {Array|null} routing
 */
async function withModules(routing) {
  if (!routing) return routing;
  return Promise.all(routing.map(async (entry) => {
    if (typeof entry.handler !== 'string') return entry;
    try {
      return { ...entry, handler: await import(pathToFileURL(entry.handler).href) };
    } catch (err) {
      throw new Error(`Routing names handler ${entry.handler}, which could not be imported: ${err.message}`);
    }
  }));
}

async function startMockServer(specDirs = null, seedDir = null, storeKind = null, routing = null) {
  try {
    // Arguments first, so --help and a bad argument print without the banner.
    if (specDirs === null) {
      const parsed = parseSpecDirs();
      specDirs = parsed.specDirs;
      seedDir = seedDir ?? parsed.seedDir;
      storeKind = storeKind ?? parsed.storeKind;
      routing = routing ?? parsed.routing;
      routing = await withModules(routing);
    }

    console.log('='.repeat(70));
    console.log('🚀 Starting Mock API Server');
    console.log('='.repeat(70));

    // Resolved here as well as in parseSpecDirs, because a caller that passes
    // specDirs explicitly — the test runner does — skips that branch entirely,
    // so MOCK_STORE was being read only when the CLI parsed its own arguments.
    // The whole functional suite appeared to pass against the in-memory store
    // while silently running on SQLite.
    storeKind = process.env.MOCK_STORE || storeKind || 'sqlite';
    if (storeKind !== 'sqlite' && storeKind !== 'memory') {
      throw new Error(`Unknown store '${storeKind}' — expected 'sqlite' or 'memory'`);
    }

    // Choose the store before anything seeds or registers a route. SQLite
    // stays the default so `mock:start` behaves as it always has.
    store = storeKind === 'memory' ? createMemoryStore() : createSqliteStore();
    if (storeKind === 'memory') {
      console.log('  Store: in-memory (data will not survive this process)');
    }
    // How /mock/reseed gets its documents. A function rather than a value so
    // a directory is re-read on each call, picking up edits since boot. An
    // artifact has nothing to re-read, so it is parsed again instead — which
    // still answers the question honestly: these are the documents this server
    // was started from.
    const readDocs = () => specDirs.flatMap((dir) => (
      isArtifactPath(dir)
        ? [...contractsFromArtifactFile(dir).docs, ...(seedDir ? discover(seedDir).map(load) : [])]
        : [...new Set([dir, seedDir].filter(Boolean))].flatMap((d) => discover(d)).map(load)
    ));
    let apiSpecs = [];
    let allStateMachines = [];
    let allSlaTypes = [];
    let allMetrics = [];
    let allConfigs = [];
    let allCompositions = [];
    let allRulesFiles = [];
    let allGraphs = [];
    const allRegistries = {};
    // This server's own state, kept apart from any other mock in the process.
    const instance = createInstance({ store });
    for (const specsDir of specDirs) {
      const result = isArtifactPath(specsDir)
        ? await performSetup({ ...contractsFromArtifactFile(specsDir), seedDir, verbose: true, store, instance })
        : await performSetup({ specsDir, seedDir, verbose: true, store, instance });
      apiSpecs = apiSpecs.concat(result.apiSpecs);
      allStateMachines = allStateMachines.concat(result.stateMachines);
      allSlaTypes = allSlaTypes.concat(result.slaTypes);
      allMetrics = allMetrics.concat(result.metrics);
      allConfigs = allConfigs.concat(result.configs || []);
      allCompositions = allCompositions.concat(result.compositions || []);
      allRulesFiles = allRulesFiles.concat(result.rulesFiles || []);
      allGraphs = allGraphs.concat(result.graphs || []);
      for (const [type, entries] of Object.entries(result.registries || {})) {
        allRegistries[type] = { ...allRegistries[type], ...entries };
      }
    }



    // The same server a page builds from here on (src/assemble-server.js).
    const baseUrl = `http://${HOST}:${PORT}`;
    let assembled;
    try {
      assembled = assembleServer(
        {
          apiSpecs, stateMachines: allStateMachines, slaTypes: allSlaTypes, metrics: allMetrics,
          configs: allConfigs, compositions: allCompositions, rulesFiles: allRulesFiles,
          graphs: allGraphs, registries: allRegistries,
        },
        // Startup always loads mock data: the release's own, and --seed's as
        // well when given. So /mock/reseed reloads it too. Keyed off --seed, a
        // server started without it emptied every collection on reseed.
        { store, instance, readDocs, seeded: true, baseUrl, routing: routing ?? [] },
      );
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
    const { routes, identifying, schemes, endpoints: allEndpoints, rpcEndpoints, overridden, routed, receives } = assembled;
    for (const key of overridden.applied) console.log(`  ${key} - contract route, custom handler`);
    if (overridden.unmatched.length > 0) {
      console.warn(`  Note: no contract route declares ${overridden.unmatched.join(', ')} — not overridden`);
    }
    for (const key of routed) console.log(`  ROUTE ${key}`);
    for (const { id } of receives) console.log(`  ROUTE ${id}`);

    // The route table is the server. 404 and unhandled-throw live in the
    // dispatcher, so there are no trailing middleware layers to fall through to.
    // As a server, a token the caller sends is checked against the
    // environment's OpenID Connect provider, and a bad one refused (verify-token.js).
    const dispatch = identifying(createDispatcher(routes));
    const verify = tokenVerifier(schemes);
    const server = createNodeServer(verify ? async (request) => {
      const why = await verify(request).catch((error) => `the sign-in provider couldn't be reached: ${error.message}`);
      if (!why) return dispatch(request);
      return Response.json({ code: 'UNAUTHORIZED', message: `Not signed in: ${why}.` }, {
        status: 401, headers: { 'WWW-Authenticate': 'Bearer error="invalid_token"' },
      });
    } : dispatch);

    // Start the server — if the port is in use, kill the existing process and retry once.
    await new Promise((resolve, reject) => {
      httpServer = server.listen(PORT, HOST, () => {
        console.log('\n' + '='.repeat(70));
        console.log('✓ Mock API Server Started Successfully!');
        console.log('='.repeat(70));
        console.log(`\n📡 Mock Server:    http://${HOST}:${PORT}`);
        console.log(`❤️  Health Check:   http://${HOST}:${PORT}/health`);
        resolve();
      });
      httpServer.once('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`\nPort ${PORT} is already in use — killing existing process and retrying...`);
          try {
            execSync(`npx kill-port ${PORT}`, { stdio: 'ignore' });
          } catch { /* ignore if nothing to kill */ }
          httpServer = server.listen(PORT, HOST, () => {
            console.log('\n' + '='.repeat(70));
            console.log('✓ Mock API Server Started Successfully!');
            console.log('='.repeat(70));
            console.log(`\n📡 Mock Server:    http://${HOST}:${PORT}`);
            console.log(`❤️  Health Check:   http://${HOST}:${PORT}/health`);
            resolve();
          });
          httpServer.once('error', reject);
        } else {
          reject(err);
        }
      });
    });

    // Display available endpoints
    console.log('\n' + '='.repeat(70));
    console.log('Available Endpoints:');
    console.log('='.repeat(70));

    for (const api of allEndpoints) {
      console.log(`\n${api.title}:`);

      // Group by method
      const byMethod = {};
      for (const endpoint of api.endpoints) {
        if (!byMethod[endpoint.method]) {
          byMethod[endpoint.method] = [];
        }
        byMethod[endpoint.method].push(endpoint);
      }

      // Display in order: GET, POST, PATCH, DELETE
      for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
        if (byMethod[method]) {
          for (const endpoint of byMethod[method]) {
            console.log(`  ${endpoint.method.padEnd(6)} http://${HOST}:${PORT}${endpoint.path}`);
          }
        }
      }
    }

    // Display RPC endpoints (state machine transitions)
    if (rpcEndpoints.length > 0) {
      console.log(`\nState Machine RPC Endpoints:`);
      for (const ep of rpcEndpoints) {
        console.log(`  ${ep.method.padEnd(6)} http://${HOST}:${PORT}${ep.path} - ${ep.description}`);
      }
    }

    // Example curl commands
    console.log('\n' + '='.repeat(70));
    console.log('Example Commands:');
    console.log('='.repeat(70));

    for (const api of allEndpoints) {
      const listEndpoint = api.endpoints.find(e => e.method === 'GET' && !e.path.includes('{'));
      if (listEndpoint) {
        console.log(`  curl http://${HOST}:${PORT}${listEndpoint.path}`);
      }
    }

    console.log('\n' + '='.repeat(70));
    console.log('\n✓ Server ready to accept requests!\n');

    // The live route table. Returned so a caller can substitute an endpoint —
    // `routes.get('GET /x').handler = fetch` — which is what #283 needs and is
    // the reason handlers have `fetch`'s signature.
    return { routes };

  } catch (error) {
    console.error('\n❌ Failed to start mock server:', error.message);
    console.error(error);
    process.exit(1);
  }
}

/**
 * Stop the server gracefully
 */
async function stopServer(exitProcess = true) {
  console.log('\n\nStopping server...');

  try {
    // Close databases
    store?.close();
    console.log('✓ Databases closed');

    // Stop Express server
    if (httpServer) {
      return new Promise((resolve) => {
        httpServer.close(() => {
          console.log('✓ Mock server stopped');
          httpServer = null;
          resolve();
        });
        // Force-close all open connections so the port is released immediately.
        // Without this, keep-alive connections delay the 'close' event and leave
        // the port bound, causing EADDRINUSE on the next startMockServer call.
        httpServer.closeAllConnections?.();
      });
    }
  } catch (error) {
    console.error('Error stopping server:', error);
  }

  if (exitProcess) {
    process.exit(0);
  }
}

/**
 * Check if server is already running on the specified port
 */
async function isServerRunning(host = HOST, port = PORT) {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}:${port}/`, (res) => {
      resolve(true);
    });
    req.on('error', () => {
      resolve(false);
    });
    req.end();
  });
}

/**
 * Where --detach writes the server's output: --log's file, or mock-server.log
 * inside --log's directory; without --log, mock-server.log beside the first
 * --spec. A --spec that names a file (contracts.json) puts the log in that
 * file's directory, not inside the file's name, which fails with ENOTDIR.
 *
 * @param {string[]} args - The command's arguments
 * @returns {string}
 */
function detachLogFile(args) {
  const isDirectory = (path) => {
    try { return statSync(path).isDirectory(); } catch { return false; }
  };
  const logArg = args.find(a => a.startsWith('--log='))?.split('=')[1];
  if (logArg) {
    const logResolved = resolve(logArg);
    return isDirectory(logResolved) ? resolve(logResolved, 'mock-server.log') : logResolved;
  }
  const spec = resolve(args.find(a => a.startsWith('--spec='))?.split('=')[1] || process.cwd());
  return resolve(isDirectory(spec) ? spec : dirname(spec), 'mock-server.log');
}

// Export for programmatic use
export { startMockServer, stopServer, isServerRunning, releaseRouting, detachLogFile };

// Only auto-start if run directly (not imported)
const entryUrl = process.argv[1] ? String(new URL(`file://${realpathSync(process.argv[1])}`)) : '';
if (import.meta.url === entryUrl) {
  const args = process.argv.slice(2);

  if (args.includes('--stop')) {
    try {
      execSync(`npx kill-port ${PORT}`, { stdio: 'inherit' });
      console.log(`Mock server stopped (port ${PORT}).`);
    } catch {
      console.log(`No process running on port ${PORT}.`);
    }
  } else if (args.includes('--detach')) {
    // Re-spawn this script without --detach, fully detached
    const forwardArgs = args.filter(a => a !== '--detach' && !a.startsWith('--log='));
    const logFile = detachLogFile(args);
    const out = openSync(logFile, 'w');
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...forwardArgs], {
      detached: true,
      stdio: ['ignore', out, out],
    });
    child.unref();
    console.log(`Mock server started in background (pid ${child.pid})`);
    console.log(`Logs: ${logFile}`);
    console.log(`Stop:  npx blueprint-mock --stop`);
  } else {
    // Handle graceful shutdown
    process.on('SIGINT', () => stopServer(true));
    process.on('SIGTERM', () => stopServer(true));

    // Start the server
    startMockServer();
  }
}
