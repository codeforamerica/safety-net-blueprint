/**
 * Shared setup for functional tests.
 *
 * Discovers all *-openapi.yaml fixtures, builds them with their overlay and
 * releases the build, generates TypeScript clients from the release, and
 * provides server start/stop helpers.
 *
 * Use from run-tests.js (--functional flag) or directly:
 *   node tests/functional/setup.js
 */

import { spawn } from 'child_process';
import { readdirSync } from 'fs';
import { join, resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import { startMockServer, stopServer } from '../../cli/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const fixturesDir = join(__dirname, 'fixtures');
export const buildDir = join(__dirname, 'build');
// blueprint-release writes each release in a folder of its environment's
// name, here mock, after its env file, mock.env.
const releasesDir = join(__dirname, 'released');
export const releasedDir = join(releasesDir, 'mock');
export const generatedDir = join(__dirname, 'generated', 'typescript');

// Paths to build.js and release.js (in blueprint-cli package)
const buildScript = resolve(__dirname, '..', '..', '..', 'blueprint-cli', 'scripts', 'build.js');
const releaseScript = resolve(__dirname, '..', '..', '..', 'blueprint-cli', 'scripts', 'release.js');
// Path to clients-typescript.js (in blueprint-cli package)
const generateScript = resolve(__dirname, '..', '..', '..', 'blueprint-cli', 'scripts', 'generate-ts-clients.js');

/**
 * Spawn a node script and wait for it to complete.
 * @param {string} scriptPath - Absolute path to the script
 * @param {string[]} args - CLI args to pass
 * @returns {Promise<void>}
 */
function runScript(scriptPath, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('node', [scriptPath, ...args], { stdio: 'inherit', shell: false });
    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Script ${basename(scriptPath)} exited with code ${code}`));
      }
    });
    proc.on('error', reject);
  });
}

/**
 * Build all *-openapi.yaml fixtures, release the build, and generate
 * TypeScript clients. Builds the entire fixtures directory in one pass (so
 * build.js cleans and rewrites buildDir in one go), releases it with the
 * fixtures' addresses (mock.env), as the mock runs, then generates clients
 * from the release.
 * @returns {Promise<void>}
 */
export async function setupFunctional() {
  const fixtures = readdirSync(fixturesDir).filter(f => f.endsWith('-openapi.yaml'));

  if (fixtures.length === 0) {
    console.log('No fixture specs found in', fixturesDir);
    return;
  }

  console.log(`\nBuilding ${fixtures.length} fixture spec(s)...`);
  // Build the entire fixtures directory into buildDir in one pass.
  // build.js discovers all *-openapi.yaml files in the spec dir and writes
  // them to outDir, applying relationship resolution on the way.
  const overlayDir = join(fixturesDir, 'overlay');
  // Not dereferenced. Dereferencing replaces every $ref, and a dereferenced
  // fixture cannot exercise ref resolution at all — which is how four bugs in
  // the move away from dereferencing passed this suite and were caught only
  // against the real contract set (#448). Refs intact is also what the server
  // actually meets: packages/generated/build is not dereferenced
  // and carries 1089 external refs.
  //
  // Both the server and the TypeScript client generator read this one output.
  // Dereferencing turned out to be needed by neither — what it
  // was really doing here was hiding an invalid UUID in ChildExample1, which
  // it dropped from seeding rather than seeding and failing on.
  await runScript(buildScript, [`--spec=${fixturesDir}`, `--overlay=${overlayDir}`, `--out=${buildDir}`]);

  console.log('\nReleasing the build...');
  await runScript(releaseScript, [`--spec=${buildDir}`, `--out=${releasesDir}`, `--env-variables=${join(__dirname, 'mock.env')}`]);

  // Generate TypeScript clients from the release the server runs
  console.log('\nGenerating TypeScript clients...');
  await runScript(generateScript, [`--spec=${releasedDir}`, `--out=${generatedDir}`]);

  console.log('\nFunctional test setup complete.');
}

/**
 * Start the mock server on the released fixtures.
 * @param {'sqlite'|'memory'|null} [storeKind] - Where resources are held.
 * @returns {Promise<void>}
 */
export async function startFunctionalServer(storeKind = null) {
  await startMockServer([releasedDir], null, storeKind);
}

/**
 * Stop the mock server.
 * @returns {Promise<void>}
 */
export async function stopFunctionalServer() {
  await stopServer(false);
}

// When run directly, execute the full setup (resolve + generate) and exit
const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isDirectRun) {
  setupFunctional().catch((err) => {
    console.error('Setup failed:', err);
    process.exit(1);
  });
}
