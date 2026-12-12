/**
 * A site's environments, on every page of a built explorer: each one config.yaml
 * lists, with its routing. With type mock, its routing file (blueprint-core's
 * base-contracts/schemas/routing-schema.yaml), relative to config.yaml, says which operations
 * something other than the mock in the page answers — a service at a URL, or a
 * module of handlers, such as a transcription session adapter for one provider.
 *
 * A page opened from disk can't import a module, so the build bundles each
 * file and the handler modules it names, with whatever they import, into one
 * script, site-routing.js, that sets BlueprintExplorer.environments. Each
 * routing file is checked against the contracts first (core's validateRouting),
 * so a mistake fails the build, not a visitor's page.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';
import yaml from 'js-yaml';
import { discover, load, validateRouting } from '@codeforamerica/blueprint-core';
import { readEnvironments, releaseFor } from './environments.js';
import { specDirOption, pagesUnder } from './paths.js';

/** The bundled routing, in the built site. */
export const SITE_ROUTING = 'site-routing.js';
const MARK = '<!-- the site\'s routing -->';

/**
 * A routing file, checked against contracts, as code: its entries, each module
 * it names imported once (as `module<n>`, numbered from `first`), in place of
 * its path.
 *
 * @returns {{ imports: string[], routes: string, modules: number }}
 * @throws {Error} Naming every problem
 */
function routingCode(file, named, docs, first) {
  if (!existsSync(file)) throw new Error(`config.yaml names routing: ${named}, but ${file} doesn't exist.`);
  const text = readFileSync(file, 'utf8');
  const document = file.endsWith('.json') ? JSON.parse(text) : yaml.load(text);

  const { errors, warnings } = validateRouting(document, docs);
  const entries = Array.isArray(document?.routing) ? document.routing : [];
  for (const entry of entries) {
    if (typeof entry?.handler === 'string' && !existsSync(resolve(dirname(file), entry.handler))) {
      errors.push(`${named} names handler ${entry.handler}, which doesn't exist beside it`);
    }
  }
  for (const warning of warnings) console.warn(`  Warning (${named}): ${warning}`);
  if (errors.length) throw new Error(`${named} is not valid:\n${errors.map((e) => `  ${e}`).join('\n')}`);

  // One import per module, and the entries as written, each module in place of its path.
  const modules = entries.map((entry) => (typeof entry.handler === 'string' ? resolve(dirname(file), entry.handler) : null));
  let n = first;
  const names = modules.map((path) => (path ? `module${n++}` : null));
  const imports = modules.map((path, i) => (path ? `import * as ${names[i]} from ${JSON.stringify(path)};` : '')).filter(Boolean);
  const routes = entries.map((entry, i) => {
    const { handler, ...rest } = entry;
    // The file as written, for the control panel to name (try-it/routing.js, HANDLER_FILE).
    return modules[i]
      ? `{ ...${JSON.stringify(rest)}, handler: ${names[i]}, [Symbol.for('blueprint-explorer.handler-file')]: ${JSON.stringify(handler)} }`
      : JSON.stringify(entry);
  }).join(',\n  ');
  return { imports, routes: `[${routes}]`, modules: n - first };
}

/**
 * Bundle each environment config.yaml lists into the built site, as
 * BlueprintExplorer.environments, for the page to apply the one picked
 * (try-it/environments.js): its config, overlays and sign-in, its routing
 * type, and with type mock its routing file, checked against its release of
 * the contracts, with the modules it names.
 *
 * @param {{ configDir: string, outDir: string, specDir: string }} options -
 *   specDir is the build the site is made from, before any environment's
 *   release
 * @throws {Error} Naming every problem, when a file or a module is missing or the routing is wrong
 */
export async function bundleSiteRouting({ configDir, outDir, specDir, resolvedDir }) {
  specDir = specDirOption(specDir, resolvedDir);
  const environments = readEnvironments(configDir);
  const docs = discover(specDir).map(load);

  const imports = [];
  const listed = environments.map((environment) => {
    const { routing, ...rest } = environment;
    // Every environment's release, checked here: the page releases the one
    // picked, and a missing value would stop it there.
    const released = releaseFor(docs, environment);
    let routes = '[]';
    if (routing?.file) {
      const code = routingCode(join(configDir, routing.file), routing.file, released, imports.length);
      imports.push(...code.imports);
      routes = code.routes;
    }
    // Its routing as config.yaml has it, with the file's entries in place of
    // the file. With type env there are none: the page sends each call to its
    // API's address (try-it/routing.js).
    return `{ ...${JSON.stringify(rest)}, routing: { type: ${JSON.stringify(routing.type)}, entries: ${routes} } }`;
  });
  const named = 'config.yaml\'s environments';
  const entry = `${imports.join('\n')}
globalThis.BlueprintExplorer ??= {};
globalThis.BlueprintExplorer.environments = [
  ${listed.join(',\n  ')}];
`;
  const { build } = await import('esbuild');
  await build({
    stdin: { contents: entry, resolveDir: configDir, sourcefile: 'site-routing-entry.js' },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    outfile: join(outDir, SITE_ROUTING),
    logLevel: 'error',
    banner: { js: `// ${named}, and the modules it names, bundled by the explorer's build.` },
  });
}

/**
 * Load the bundled routing on every page of a built explorer, where it isn't
 * yet, at the end of the page, after the site's own script: before the
 * deferred scripts that start the mock. Nothing to do when there's none.
 *
 * @param {string} contentDir - The built explorer
 */
export function addSiteRouting(contentDir) {
  if (!existsSync(join(contentDir, SITE_ROUTING))) return;
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(MARK) || !html.includes('</body>')) continue;
    const root = '../'.repeat(relative(contentDir, page).split(sep).length - 1);
    const at = html.lastIndexOf('</body>');
    writeFileSync(page, `${html.slice(0, at)}${MARK}\n<script src="${root}${SITE_ROUTING}"></script>\n${html.slice(at)}`);
  }
}
