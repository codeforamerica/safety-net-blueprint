/**
 * try-it/build.js
 *
 * Builds the Scenarios page into <contentDir>/scenarios/: the set's Arazzo
 * scenarios, played a step at a time against the mock server running in the
 * page, derived from the contract set. The page runs the mock
 * try-it/build-mock.js writes into <contentDir>/mock/.
 *
 * Beside the page goes tours.json, the scenarios the page offers, for
 * the hub's card to link to each with `index.html#tour=<path>`.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { sourceLinks, apiReferencePages } from '../lib/paths.js';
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

  // So a step can link to the file it ran, and to its operation's page in the
  // API reference, built before this one.
  const pageConfig = JSON.stringify({ sourceLinks: sourceLinks(docs), firstTour: config.first_tour ?? null, apiPages: apiReferencePages(contentDir) });
  // The same way back to the explorer every other page has.
  const crumbs = breadcrumb([{ label: 'Scenarios' }]);
  const page = readFileSync(join(__dirname, 'page.html'), 'utf8').replace('<body>', () => `<body>\n${crumbs}`).replace(
    '<script type="module">',
    () => `<script type="application/json" id="page-config">${pageConfig.replace(/</g, '\\u003c')}</script>\n` +
      '<script src="../mock/mock.js"></script>\n<script type="module">',
  );
  writeFileSync(join(outputDir, 'index.html'), page);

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
  const fileName = (path) => String(path ?? '').split(/[?#]/)[0].split('/').pop();
  const arazzo = docs.filter((doc) => doc.type === 'arazzo');
  const runIn = new Set(arazzo.flatMap((doc) => (doc.content.sourceDescriptions ?? [])
    .filter((source) => source.type === 'arazzo').map((source) => fileName(source.url))));
  return arazzo
    .filter((doc) => !runIn.has(fileName(doc.relativePath)))
    .map((doc) => ({ path: doc.relativePath, title: doc.content.info?.title ?? fileName(doc.relativePath) }));
}
