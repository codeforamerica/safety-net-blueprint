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

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { discover, load } from '@codeforamerica/blueprint-core';
import { loadConfig } from '../lib/config.js';
import { buildSpecLink, specDirOption } from '../lib/paths.js';
import { breadcrumb } from '../lib/html.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, specDir: string }} opts
 */
export function build({ contentDir, specDir, resolvedDir }) {
  specDir = specDirOption(specDir, resolvedDir);
  const outputDir = join(contentDir, 'scenarios');
  rmSync(outputDir, { recursive: true, force: true });

  // The page only for a set that has scenarios to play.
  const tours = toursIn(discover(specDir).map(load));
  if (!tours.length) return;
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, 'tours.json'), JSON.stringify(tours));

  // Where each step's contract file is browsable, from config.yaml's repo,
  // and the scenario the page opens with.
  const config = loadConfig(contentDir);
  const sourceUrl = buildSpecLink(config.repo, '')?.replace(/\/$/, '') ?? null;
  // The API reference pages built before this one, so a step can link to its
  // operation's page only when there is one.
  const apiDir = join(contentDir, 'api-reference');
  const apiPages = existsSync(apiDir)
    ? readdirSync(apiDir).filter((name) => name.endsWith('.html') && name !== 'index.html').map((name) => name.slice(0, -'.html'.length))
    : [];
  const pageConfig = JSON.stringify({ sourceUrl, firstTour: config.first_tour ?? null, apiPages });
  // The same way back to the explorer every other page has.
  const crumbs = breadcrumb([{ label: 'Explorer', href: '../index.html' }, { label: 'Scenarios' }]);
  const page = readFileSync(join(__dirname, 'page.html'), 'utf8').replace('<body>', () => `<body>\n${crumbs}`).replace(
    '<script type="module">',
    () => `<script type="application/json" id="page-config">${pageConfig.replace(/</g, '\\u003c')}</script>\n` +
      '<script src="../mock/mock.js"></script>\n<script src="../mock/contracts.js"></script>\n<script type="module">',
  );
  writeFileSync(join(outputDir, 'index.html'), page);

  console.log(`Scenarios: ${tours.length} → ${outputDir}`);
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
