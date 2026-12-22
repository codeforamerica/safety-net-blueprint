/**
 * playground/build.js
 *
 * Builds the playground into <contentDir>/playground/: a page for each
 * package with demos, apps that show what its contracts do as they're used.
 * A package offers them under its `./demos` export, which gives `demos`, each
 * with an id, a title, a sentence on what it is, and mount(element, given),
 * which draws it and returns how to take it down. The explorer knows nothing
 * of what a demo does.
 *
 * A demo is given what any app takes from where it's deployed:
 *
 *   fetch       what it sends with: to the page's mock, each call that
 *               changes something logged in Activity, as on the API reference
 *   apis        where each context's API is, by context
 *   contracts   the set's contracts, as released for the environment picked
 *               in the page's header, as core's artifact (extract)
 *   settings    the set's settings for the package, from its blueprint.yaml,
 *               each file they name a data: URL (lib/package-settings.js)
 *
 * The page runs the mock with the environment's routing and sign-in, and the
 * scheduler that fires the timers the contracts ask for (try-it/scheduler.js),
 * as a deployment would. Under each demo's title are the scenarios about its
 * context, to see it step by step, as a context's overview has them.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { extname, join } from 'path';
import { pathToFileURL } from 'url';
import { buildSync } from 'esbuild';
import { esc } from '../lib/html.js';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { POINTER } from '../lib/hidden-sections.js';
import { packageSettings, settingFiles } from '../lib/package-settings.js';
import { toursIn } from '../try-it/build.js';

/** The page's own look, beside the site's: a demo's title, what it is, and the scenarios about it. */
const STYLE = `
  .pg-demo-section > h1 { font-size: 1.6rem; margin: 0 0 .25rem; color: var(--color-primary); }
  .pg-intro { color: var(--color-base-light); margin: 0 0 .5rem; }
  .pg-step-by-step { font-size: 14px; margin: 0 0 1.25rem; }
`;

/** The media type of a file a setting names, by its extension, for its data: URL. */
const MEDIA_TYPES = {
  '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.webm': 'audio/webm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.json': 'application/json', '.txt': 'text/plain',
};

/**
 * The packages in the build that offer demos, as installed where the set is:
 * each with its `./demos` module and the context it's for.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {Array<{ name: string, entry: string, domain: string }>}
 */
export function demoPackages(docs) {
  const installed = createRequire(join(process.cwd(), 'package.json'));
  return [...new Set(docs.map((doc) => doc.package).filter(Boolean))].sort().flatMap((name) => {
    let entry;
    try { entry = installed.resolve(`${name}/demos`); } catch { return []; }
    const domain = docs.find((doc) => doc.package === name && doc.domain)?.domain;
    return domain ? [{ name, entry, domain }] : [];
  });
}

/** The page a package's demos are on, by its context. */
export const demoPage = (domain) => `${domain}.html`;

/**
 * The set's settings for a package, each file they name read from the site,
 * where the site's build copied it (site.js), as a data: URL.
 */
function settingsWithFiles(docs, name, contentDir) {
  const settings = structuredClone(packageSettings(docs, name));
  for (const { at, path } of settingFiles(docs, name)) {
    const from = join(contentDir, path);
    const type = MEDIA_TYPES[extname(from).toLowerCase()] ?? 'application/octet-stream';
    if (!existsSync(from)) throw new Error(`Playground: the set's settings for ${name} name ${at.join('.')}: ${path}, which isn't in the site.`);
    const parent = at.slice(0, -1).reduce((node, key) => node[key], settings);
    parent[at.at(-1)] = `data:${type};base64,${readFileSync(from).toString('base64')}`;
  }
  return settings;
}

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[] }} opts - docs: the build
 */
export async function build({ contentDir, docs }) {
  const outputDir = join(contentDir, 'playground');
  rmSync(outputDir, { recursive: true, force: true });
  const packages = demoPackages(docs);
  if (!packages.length) return;
  if (!existsSync(join(contentDir, 'mock', 'mock.js'))) {
    throw new Error('Playground: the mock is missing. Build it first (try-it/build-mock.js); siteFrom does.');
  }
  mkdirSync(outputDir, { recursive: true });

  // Each package's demos, as it describes them.
  const offered = [];
  for (const pkg of packages) {
    const { demos = [] } = await import(pathToFileURL(pkg.entry).href);
    if (demos.length) offered.push({ ...pkg, demos: demos.map(({ id, title, description }) => ({ id, title, description })) });
  }
  const tours = toursIn(docs);
  // The playground's pages, the one shown marked.
  const menu = (current) => `<div class="nav-section"><div class="nav-section-label">Playground</div>${offered.map(({ domain, demos }) => demos.map(({ title }) =>
    `<a class="nav-link${domain === current ? ' nav-active' : ''}" href="${demoPage(domain)}">${esc(title)}</a>`).join('')).join('')}</div>`;

  for (const { name, entry, domain, demos } of offered) {
    // The package's demo module and what it imports, as one classic script,
    // since a page opened from disk can't import a module beside it.
    buildSync({
      entryPoints: [entry], bundle: true, format: 'iife', globalName: 'BlueprintDemo',
      outfile: join(outputDir, `${domain}.js`), nodePaths: [join(process.cwd(), 'node_modules')], logLevel: 'error',
    });
    // The scenarios about its context, to see it step by step, under each
    // demo's title, in the page as it's built, so a site that hides
    // Scenarios shows them as plain text (hidden-sections.js).
    const about = tours.filter((tour) => docs.find((doc) => doc.relativePath === tour.path)?.content?.info?.['x-domain'] === domain);
    const stepByStep = about.length
      ? `<p class="pg-step-by-step"><span ${POINTER}>See it step by step: ${about.map((tour) => `<a href="../scenarios/index.html#tour=${encodeURIComponent(tour.path)}">${esc(tour.title)}</a>`).join(', ')}.</span></p>`
      : '';
    // Each demo's place: its title and what it is, then where it's drawn.
    const places = demos.map(({ id, title, description }) => `<section class="pg-demo-section">
  <h1>${esc(title)}</h1>
  ${description ? `<p class="pg-intro">${esc(description)}</p>` : ''}
  ${stepByStep}
  <div data-demo="${esc(id)}"></div>
</section>`).join('\n');
    // What runs it: the explorer's runtime, the package's demos, and the
    // set's settings for the package (playground/host.js).
    const settings = JSON.stringify(settingsWithFiles(docs, name, contentDir)).replace(/</g, '\\u003c');
    const runs = `<script type="application/json" id="demo-settings">${settings}</script>
<script src="../mock/mock.js"></script>
<script src="${domain}.js"></script>
<script type="module">
// Classic scripts beside the page define both, so it works opened from disk.
await globalThis.BlueprintMock.hostDemos({
  demos: globalThis.BlueprintDemo.demos,
  settings: JSON.parse(document.getElementById('demo-settings').textContent),
  scope: new URL('../mock/', location.href).href,
  askIn: document.getElementById('sign-in-ask'),
});
</script>`;
    const title = demos.map((demo) => demo.title).join(', ');
    const page = twoColumnPage({
      title: `${title} · Playground`,
      breadcrumbs: [{ label: 'Playground' }, { label: title }],
      headerHtml: '',
      navHtml: menu(domain),
      mainHtml: `<div id="sign-in-ask"></div>\n${places}\n${runs}`,
      // Links and code as the other pages have them.
      extraStyle: `${CONTENT_STYLE}${STYLE}`,
    });
    writeFileSync(join(outputDir, demoPage(domain)), page);
  }
  // The section's own page: the first package's.
  writeFileSync(join(outputDir, 'index.html'), readFileSync(join(outputDir, demoPage(offered[0].domain)), 'utf8'));
  console.error(`Playground: ${offered.map(({ name }) => name).join(', ')} → ${outputDir}`);
}
