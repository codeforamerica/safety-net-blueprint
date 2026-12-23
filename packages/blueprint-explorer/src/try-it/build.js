/**
 * try-it/build.js
 *
 * Builds the Scenarios page into <contentDir>/scenarios/: the set's Arazzo
 * scenarios, played a step at a time against the mock server running in the
 * page, derived from the contract set. The page runs the mock
 * try-it/build-mock.js writes into <contentDir>/mock/.
 *
 * Beside the page goes tours.json, the scenarios the page offers, for
 * the hub's card to link to each with `index.html#tour=<path>`; and a page
 * for each context with scenarios about it (toursAbout), `CONTEXT.html`, the
 * same page offering only those, for the context's Scenarios tab.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { fileNameOf, sourceLink } from '../lib/paths.js';
import { breadcrumb } from '../lib/html.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build, which the page releases; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
  const outputDir = join(contentDir, 'scenarios');
  rmSync(outputDir, { recursive: true, force: true });

  // The page only for a set that has scenarios to play.
  const tours = toursIn(docs);
  if (!tours.length) return;
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'tours.json'), JSON.stringify(tours));

  // Where each contract file is in its package's repository, by its path in
  // the set, so a step can link to the file it ran (sourceLink).
  const sourceLinks = Object.fromEntries(docs.flatMap((doc) => {
    const link = sourceLink(doc);
    return link ? [[doc.relativePath, link]] : [];
  }));
  // The API reference pages built before this one, so a step can link to its
  // operation's page only when there is one.
  const apiDir = join(contentDir, 'api-reference');
  const apiPages = existsSync(apiDir)
    ? readdirSync(apiDir).filter((name) => name.endsWith('.html') && name !== 'index.html').map((name) => name.slice(0, -'.html'.length))
    : [];
  // The same way back to the explorer every other page has.
  const crumbs = breadcrumb([{ label: 'Scenarios' }]);
  const template = readFileSync(join(__dirname, 'page.html'), 'utf8');
  // The page, offering every scenario or only those named (`only`).
  const page = (only = null) => {
    const pageConfig = JSON.stringify({ sourceLinks, firstTour: only ? only[0] : config.first_tour ?? null, apiPages, only });
    return template.replace('<body>', () => `<body>\n${crumbs}`).replace(
      '<script type="module">',
      () => `<script type="application/json" id="page-config">${pageConfig.replace(/</g, '\\u003c')}</script>\n` +
        '<script src="../mock/mock.js"></script>\n<script type="module">',
    );
  };
  writeFileSync(join(outputDir, 'index.html'), page());
  const domains = [...new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain).map((doc) => doc.domain))];
  for (const domain of domains) {
    const about = toursAbout(docs, domain);
    if (about.length) writeFileSync(join(outputDir, `${domain}.html`), page(about.map((tour) => tour.path)));
  }

  console.error(`Scenarios: ${tours.length} → ${outputDir}`);
}

/**
 * The scenarios the page offers, as it finds them: every Arazzo
 * document but one that others name as a source of type arazzo, which holds
 * workflows they run inside their own steps.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {{ path: string, title: string }[]}
 */
export function toursIn(docs) {
  const arazzo = docs.filter((doc) => doc.type === 'arazzo');
  const runIn = new Set(arazzo.flatMap((doc) => (doc.content.sourceDescriptions ?? [])
    .filter((source) => source.type === 'arazzo').map((source) => fileNameOf(source.url))));
  return arazzo
    .filter((doc) => !runIn.has(fileNameOf(doc.relativePath)))
    .map((doc) => ({ path: doc.relativePath, title: doc.content.info?.title ?? fileNameOf(doc.relativePath) }));
}

/**
 * The scenarios about a context: those that call its APIs. Each lists them in
 * sourceDescriptions, but for one it marks x-internal, which it only uses
 * along the way. A scenario that spans contexts is about each it calls.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @param {string} domain - As the documents name it, such as `decision-support`
 * @returns {{ path: string, title: string }[]}
 */
export function toursAbout(docs, domain) {
  const files = new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain === domain).map((doc) => fileNameOf(doc.relativePath)));
  return toursIn(docs).filter((tour) => docs.find((doc) => doc.relativePath === tour.path)?.content?.sourceDescriptions
    ?.some((source) => source.type === 'openapi' && source['x-internal'] !== true && files.has(fileNameOf(source.url))));
}
