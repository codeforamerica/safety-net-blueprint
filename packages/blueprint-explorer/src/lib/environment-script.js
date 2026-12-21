/**
 * An environment of a portal, and the list of them every page loads, which
 * the portal command writes from releases (src/portal.js).
 *
 * Each environment is a script, environments/NAME.js, which sets
 * BlueprintExplorer.loaded[NAME] from its release: its contracts, with its
 * addresses and sign-in; its routing, the release's config/routing.yaml, with
 * the adapter modules it names bundled in, since a page opened from disk can't
 * import a module; and its portal settings, the release's config/portal.yaml
 * (contracts/schemas/portal-settings.yaml): whether the page runs the mock,
 * and the OAuth client it signs in as. The routing is checked against the release
 * (core's validateRouting), so a mistake fails the portal, not a visitor's page.
 *
 * environments.js lists the environments, by name, the first the default, as
 * a single-page app loads its configuration for the deployment it's in. Every
 * page of a site loads it, and the page loads the picked one's script
 * (try-it/environments.js).
 */

import { createHash } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { basename, dirname, relative, resolve, sep } from 'path';
import yaml from 'js-yaml';
import { buildSync } from 'esbuild';
import { generate, validateRouting } from '@codeforamerica/blueprint-core';
import { pagesUnder } from './paths.js';
import { inlineMd } from './markdown.js';
import { fileURLToPath } from 'url';

/** The top bar every page of a portal runs, bundled into environments.js. */
const TOP_BAR = fileURLToPath(new URL('../try-it/top-bar.js', import.meta.url));

/** The list of environments, in a built portal. */
export const ENVIRONMENTS = 'environments.js';
/** Where an environment's script is, in a built portal. */
export const environmentFile = (name) => `environments/${name}.js`;
const MARK = '<!-- the site\'s environments -->';

/**
 * What a page marks as running the contracts, such as the home page's card
 * for Scenarios: removed when the site lists no environments, as the
 * documentation alone, before the portal is put together.
 */
export const NEEDS_ENVIRONMENTS = 'data-needs-environments';

/**
 * A routing file, checked against contracts, as code: its entries, each module
 * it names imported once (as `module<n>`, numbered from `first`), in place of
 * its path.
 *
 * @returns {{ imports: string[], routes: string, modules: number }}
 * @throws {Error} Naming every problem
 */
function routingCode(file, named, docs, first) {
  if (!existsSync(file)) throw new Error(`The explorer's settings name routing: ${named}, but ${file} doesn't exist.`);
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
 * An environment's routing and portal settings, as a script: it sets
 * BlueprintExplorer.loaded[NAME], with the modules a routing file names
 * bundled in.
 *
 * @param {object} options
 * @param {string} options.name - The environment's name
 * @param {import('@codeforamerica/blueprint-core').Doc[]} options.docs - Its release, which the routing is checked against
 * @param {string|null} options.routing - Its routing file, or null for none
 * @param {{ mock?: boolean, oauth?: object }} options.settings - Its portal settings
 * @returns {Promise<string>}
 * @throws {Error} Naming every problem, when a module is missing or the routing is wrong
 */
export async function routingScript({ name, docs, routing, settings }) {
  // The page's routing types: mock, answered in the page, or env, sent to the release's addresses.
  const type = settings.mock === false ? 'env' : 'mock';
  const code = routing ? routingCode(routing, basename(routing), docs, 0) : { imports: [], routes: '[]' };
  const configDir = routing ? dirname(routing) : process.cwd();
  const entry = `${code.imports.join('\n')}
globalThis.BlueprintExplorer ??= {};
globalThis.BlueprintExplorer.loaded ??= {};
globalThis.BlueprintExplorer.loaded[${JSON.stringify(name)}] = {
  name: ${JSON.stringify(name)},
  routing: { type: ${JSON.stringify(type)}, entries: ${code.routes} },
  oauth: ${JSON.stringify(settings.oauth ?? null)},
};
`;
  const { build } = await import('esbuild');
  const bundled = await build({
    stdin: { contents: entry, resolveDir: configDir, sourcefile: 'environment-entry.js' },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'error',
    // The modules' paths in the bundle's comments are relative to the
    // release's config, wherever the portal is put together.
    absWorkingDir: configDir,
  });
  return `// The ${name} environment's routing and sign-in, bundled by the explorer.
${bundled.outputFiles[0].text}`;
}

/**
 * An environment's contracts as released, as a script: it adds them to
 * BlueprintExplorer.loaded[NAME], with a version that changes when they do,
 * so records saved against others aren't restored. Without a routing script
 * before it, the page runs the mock and signs in as no client.
 *
 * @param {{ name: string, docs: import('@codeforamerica/blueprint-core').Doc[] }} options - docs: its release
 * @returns {string}
 */
export function contractsScript({ name, docs }) {
  const contracts = JSON.stringify(generate(docs, 'artifact'));
  const version = `${name}:${createHash('sha256').update(contracts).digest('hex').slice(0, 16)}`;
  const key = JSON.stringify(name);
  return `// The ${name} environment's contracts as released.
globalThis.BlueprintExplorer ??= {};
globalThis.BlueprintExplorer.loaded ??= {};
globalThis.BlueprintExplorer.loaded[${key}] ??= { name: ${key}, routing: { type: 'mock', entries: [] }, oauth: null };
globalThis.BlueprintExplorer.loaded[${key}].version = ${JSON.stringify(version)};
globalThis.BlueprintExplorer.loaded[${key}].contracts = ${contracts};
`;
}

/**
 * The list of environments every page of a portal loads, the first the
 * default: each with its notice, if its portal settings give one
 * (portal-settings.yaml), and whether calls in it need someone signed in,
 * when its portal settings name a sign-in client and its contracts say how
 * (try-it/sign-in.js, anyScheme). After it, the top bar that reads it
 * (try-it/top-bar.js): the picker, who's signed in, and the picked one's
 * notice.
 *
 * @param {Array<{ name: string, settings?: { notice?: { type?: string, label?: string, text: string }, oauth?: object }, signIn?: boolean }>} environments
 * @returns {string}
 */
export function environmentsList(environments) {
  const listed = environments.map(({ name, settings, signIn }) => {
    const notice = settings?.notice;
    return {
      name,
      ...(notice ? { notice: { type: notice.type ?? 'info', label: notice.label ?? null, html: inlineMd(notice.text) } } : {}),
      ...(signIn ? { signIn: true } : {}),
    };
  });
  const topBar = buildSync({ entryPoints: [TOP_BAR], bundle: true, format: 'iife', platform: 'browser', target: 'es2022', write: false, logLevel: 'error' });
  return `// The environments released, the first the default, put together by the explorer.
globalThis.BlueprintExplorer ??= {};
globalThis.BlueprintExplorer.environments = ${JSON.stringify(listed)};
// The top bar that shows them (try-it/top-bar.js).
${topBar.outputFiles[0].text}`;
}

/** Marks where a page removes what runs the contracts when it has no environments. */
const HOOK = '<!-- what runs the contracts, removed without environments -->';

/**
 * On every page of the documentation, where it isn't yet, a script at its
 * end that removes what the page marks as running the contracts
 * (NEEDS_ENVIRONMENTS) when the site lists no environments, as the
 * documentation alone, before a portal is put together. It needs no file.
 *
 * @param {string} contentDir - The site
 */
export function addEnvironmentsHook(contentDir) {
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(HOOK) || !html.includes('</body>')) continue;
    const at = html.lastIndexOf('</body>');
    writeFileSync(page, `${html.slice(0, at)}${HOOK}\n<script>if (!globalThis.BlueprintExplorer?.environments?.length) for (const part of document.querySelectorAll('[${NEEDS_ENVIRONMENTS}]')) part.remove();</script>\n${html.slice(at)}`);
  }
}

/**
 * Load the list of environments on every page of a portal, where it isn't
 * yet: before the hook that would remove what runs the contracts, and after
 * the site's own script, before the deferred scripts that start the mock.
 *
 * @param {string} contentDir - The portal
 */
export function addEnvironments(contentDir) {
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(MARK) || !html.includes('</body>')) continue;
    const root = '../'.repeat(relative(contentDir, page).split(sep).length - 1);
    const at = html.includes(HOOK) ? html.indexOf(HOOK) : html.lastIndexOf('</body>');
    writeFileSync(page, `${html.slice(0, at)}${MARK}\n<script src="${root}${ENVIRONMENTS}"></script>\n${html.slice(at)}`);
  }
}
