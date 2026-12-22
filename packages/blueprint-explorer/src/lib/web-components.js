/**
 * The web components the build's packages ship (docs/architecture/package-components.md),
 * for the pages that run them: the playground, and each context's Components
 * tab. A package ships them under its `./web-components` export, describes
 * them in a Custom Elements Manifest its package.json names as
 * `customElements` (https://github.com/webcomponents/custom-elements-manifest),
 * and gives examples of them as stories in Component Story Format
 * (https://storybook.js.org/docs/api/csf), `*.stories.js` beside them.
 */

import { existsSync, readFileSync, readdirSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join } from 'path';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'url';

/** The explorer's renderer set, which every page that runs the components draws them with. */
const RENDERERS = fileURLToPath(new URL('../web-components/explorer-renderers.js', import.meta.url));

/** The script every page that runs the components loads, at the site's root. */
export const WEB_COMPONENTS = 'web-components.js';

/** Each custom element a manifest declares. */
export const elementsOf = (manifest) => (manifest?.modules ?? []).flatMap((module) => (module.declarations ?? []).filter((d) => d.tagName));

/** The folder of the package.json above a file. */
function packageDir(file) {
  let dir = dirname(file);
  while (!existsSync(join(dir, 'package.json'))) {
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
  return dir;
}

/**
 * The build's packages that ship web components, as installed where the set
 * is: each with its manifest, if it names one, and its stories' files.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @returns {Array<{ name: string, root: string|null, manifest: object|null, stories: string[] }>}
 *   root: the package's folder, which its manifest's paths are from
 */
export function packagesWithComponents(docs) {
  const installed = createRequire(join(process.cwd(), 'package.json'));
  return [...new Set(docs.map((doc) => doc.package).filter(Boolean))].sort().flatMap((name) => {
    let entry;
    try { entry = installed.resolve(`${name}/web-components`); } catch { return []; }
    const root = packageDir(entry);
    const named = root ? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).customElements : null;
    const manifest = named && existsSync(join(root, named)) ? JSON.parse(readFileSync(join(root, named), 'utf8')) : null;
    const folder = dirname(entry);
    const stories = readdirSync(folder).filter((file) => file.endsWith('.stories.js')).sort().map((file) => join(folder, file));
    return [{ name, root, manifest, stories }];
  });
}

/**
 * The packages' components, their stories and the set's clients, as
 * web-components.js at the site's root: a classic script defining
 * `BlueprintComponents`, since a page opened from disk can't import a file
 * beside it. It defines every package's components; gives `stories`, each
 * package's story modules by its name, and Lit's `render`, which draws a
 * story's template; `errorEvent`, the event a component fires when a call
 * fails; `provide(element, { baseOf, fetch, headers })`, which gives the
 * components inside the element a client of their own for each context, at
 * its address, sending with that fetch and those headers, and the explorer's
 * renderer set (web-components/explorer-renderers.js); `RENDERERS_STYLE`, its
 * styles, for the page to add; and `events`, the events the components fire,
 * as their manifests declare them, for the page to hear.
 *
 * @param {string} contentDir - The site
 * @param {Array<{ name: string, manifest: object|null, stories: string[] }>} packages - packagesWithComponents
 * @param {string} clients - The set's TypeScript clients, with the fetch transport
 */
export function writeComponents(contentDir, packages, clients) {
  const contexts = readdirSync(clients, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(clients, entry.name, 'client.gen.ts')))
    .map((entry) => entry.name);
  const path = (file) => JSON.stringify(file.replace(/\\/g, '/'));
  const entry = [
    "import { ContextProvider } from '@lit/context';",
    "import { clientsContext, renderersContext } from '@codeforamerica/blueprint-core/web-components';",
    // The explorer's renderer set, and its styles, for the page to add.
    `import { explorerRenderers } from ${path(RENDERERS)};`,
    `export { RENDERERS_STYLE } from ${path(RENDERERS)};`,
    // The event a component fires when a call fails, for the page to hear.
    "export { errorEvent } from '@codeforamerica/blueprint-core/web-components';",
    // What draws a story's template, the one Lit the components use.
    "export { render } from 'lit';",
    ...packages.map(({ name }) => `import ${JSON.stringify(`${name}/web-components`)};`),
    ...packages.flatMap(({ stories }, p) => stories.map((file, s) => `import * as story${p}_${s} from ${path(file)};`)),
    `export const events = ${JSON.stringify([...new Set(packages.flatMap(({ manifest }) => elementsOf(manifest).flatMap((element) => (element.events ?? []).map((event) => event.name))))].sort())};`,
    `export const stories = { ${packages.map(({ name, stories }, p) => `${JSON.stringify(name)}: [${stories.map((_, s) => `story${p}_${s}`).join(', ')}]`).join(', ')} };`,
    ...contexts.flatMap((name, i) => [
      `import * as api${i} from ${path(join(clients, name, 'index.ts'))};`,
      `import * as sdk${i} from ${path(join(clients, name, 'sdk.gen.ts'))};`,
      `import { createClient as createClient${i}, createConfig as createConfig${i} } from ${path(join(clients, name, 'client', 'index.ts'))};`,
    ]),
    // A context's client of its own, as hey-api has one made
    // (https://heyapi.dev/openapi-ts/clients/fetch): each of its calls given
    // its own client, and everything else in it as it is.
    'const own = (api, sdk, client) => ({ ...api, ...Object.fromEntries(Object.entries(sdk)',
    '  .filter(([, call]) => typeof call === \'function\').map(([name, call]) => [name, (options = {}) => call({ ...options, client })])) });',
    'export function provide(element, { baseOf, fetch, headers }) {',
    '  new ContextProvider(element, { context: renderersContext, initialValue: explorerRenderers });',
    `  return new ContextProvider(element, { context: clientsContext, initialValue: { ${contexts.map((name, i) => `${JSON.stringify(name)}: own(api${i}, sdk${i}, createClient${i}(createConfig${i}({ baseUrl: baseOf(${JSON.stringify(name)}), fetch, headers })))`).join(', ')} } });`,
    '}',
  ].join('\n');
  buildSync({
    stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' },
    bundle: true,
    format: 'iife',
    globalName: 'BlueprintComponents',
    outfile: join(contentDir, WEB_COMPONENTS),
    // The clients import their dependencies, such as zod, from where they
    // were generated; these are installed where the set is.
    nodePaths: [join(process.cwd(), 'node_modules')],
    logLevel: 'error',
  });
}
