/**
 * Build an explorer site from a build: every section, or one with `only`,
 * leaving out the sections config.yaml hides. The mock, which the API
 * reference, Scenarios and the playground run in the page, is built whenever
 * one of them is.
 *
 * A site is made from the build (in the Twelve-Factor App's terms), not a
 * release. The reference pages show the first environment's release, or with
 * none listed, the build released with no overlay: written to a folder beside
 * the output and removed after. Scenarios, the playground and the site's
 * routing take the build, for the page to release for the environment the
 * reader picks.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import yaml from 'js-yaml';
import { loadConfig, SECTIONS } from './lib/config.js';
import { releaseEnvironment } from './lib/environments.js';
import { pagesUnder } from './lib/paths.js';
import { HIDDEN_SECTIONS_ID, unlinkHidden } from './lib/hidden-sections.js';
import { bundleSiteRouting } from './lib/site-routing.js';
import { build as buildAnnotationsExplorer } from './annotations-explorer/build.js';
import { build as buildContextMap } from './context-map/build.js';
import { build as buildDataDictionaries } from './data-dictionaries/build.js';
import { build as buildStateMachineDocs } from './state-machine-docs/build.js';
import { build as buildRulesDocs } from './rules-docs/build.js';
import { build as buildEventCatalog } from './event-catalog.js';
import { build as buildApiReference } from './api-reference.js';
import { buildMock } from './try-it/build-mock.js';
import { build as buildTryIt } from './try-it/build.js';
import { build as buildPlayground } from './playground/build.js';
import { build as buildHub } from './hub.js';

/** The sections that run the mock in the page. */
const RUN_THE_MOCK = ['api-reference', 'scenarios', 'playground'];

/**
 * On every page, links into a hidden section as plain text. A page that runs
 * the mock also gets the hidden sections, for what it draws itself.
 *
 * @param {string} outDir - The built site
 * @param {string[]} hidden
 */
function unlinkHiddenSections(outDir, hidden) {
  if (!hidden.length) return;
  const rootUrl = pathToFileURL(join(outDir, '/')).href;
  const data = `<script type="application/json" id="${HIDDEN_SECTIONS_ID}">${JSON.stringify(hidden)}</script>\n`;
  for (const page of pagesUnder(outDir)) {
    const html = readFileSync(page, 'utf8');
    let changed = unlinkHidden(html, pathToFileURL(page).href, rootUrl, hidden);
    if (changed.includes('mock/mock.js') && !changed.includes(HIDDEN_SECTIONS_ID)) changed = changed.replace('</head>', `${data}</head>`);
    if (changed !== html) writeFileSync(page, changed);
  }
}

/**
 * @param {object} options
 * @param {string} options.builtDir - The build: a folder blueprint-build wrote
 * @param {string} options.outDir - Where the site goes
 * @param {string} [options.configDir] - Where config.yaml is; defaults to outDir. Its
 *   config.yaml, the files it names and context-map/config/ are copied to outDir.
 * @param {string} [options.authoredDir] - The authored pages; defaults to the package's own
 * @param {string|null} [options.only] - Build this section only, then the hub
 * @returns {Promise<{ environment: string|null }>} The environment the reference pages show
 * @throws {Error} When `only` names no section or a hidden one, config.yaml is wrong, a file it names is
 *   missing, an environment's release fails, or the routing is wrong
 */
export async function buildSite({ builtDir, outDir, configDir = outDir, authoredDir, only = null }) {
  if (only && !SECTIONS.includes(only)) throw new Error(`No section named ${only}. The sections: ${SECTIONS.join(', ')}.`);
  if (configDir !== outDir) copyConfig(configDir, outDir);
  const { hide = [] } = loadConfig(outDir);
  if (only && hide.includes(only)) throw new Error(`${only} is hidden in config.yaml (hide), so it isn't built.`);

  const releaseDir = join(dirname(outDir), `.${basename(outDir)}-release`);
  const released = releaseEnvironment(builtDir, configDir, releaseDir);
  try {
    const wanted = (section) => !hide.includes(section) && (!only || only === section);
    const contentDir = outDir;
    // A hidden section's pages from an earlier build don't ship.
    for (const section of hide) rmSync(join(outDir, section), { recursive: true, force: true });
    if (RUN_THE_MOCK.some(wanted)) buildMock({ contentDir, specDir: builtDir });
    if (wanted('annotations-explorer')) buildAnnotationsExplorer({ contentDir, specDir: releaseDir });
    if (wanted('context-map')) buildContextMap({ contentDir, specDir: releaseDir });
    if (wanted('data-dictionaries')) await buildDataDictionaries({ contentDir, specDir: releaseDir });
    if (wanted('state-machine-docs')) buildStateMachineDocs({ contentDir, specDir: releaseDir });
    if (wanted('rules-docs')) buildRulesDocs({ contentDir, specDir: releaseDir });
    if (wanted('event-catalog')) buildEventCatalog({ contentDir, specDir: releaseDir });
    if (wanted('api-reference')) await buildApiReference({ contentDir, specDir: releaseDir });
    if (wanted('scenarios')) buildTryIt({ contentDir, specDir: builtDir });
    if (wanted('playground')) buildPlayground({ contentDir, specDir: builtDir, configDir });
    // The site's routing, checked against the contracts and bundled with its modules.
    await bundleSiteRouting({ configDir, outDir, specDir: builtDir });
    // The hub is built last, so it can scan every page's output.
    buildHub({ contentDir, authoredDir });
    unlinkHiddenSections(outDir, hide);
  } finally {
    rmSync(releaseDir, { recursive: true, force: true });
  }
  return { environment: released.name };
}

/** Copy config.yaml, the files it names and context-map/config/ to where the site goes, where the pages read them. */
function copyConfig(configDir, outDir) {
  mkdirSync(outDir, { recursive: true });
  if (existsSync(join(configDir, 'config.yaml'))) {
    cpSync(join(configDir, 'config.yaml'), join(outDir, 'config.yaml'));
    // The site's own script, logo and pages, which config.yaml names relative to itself.
    const config = yaml.load(readFileSync(join(configDir, 'config.yaml'), 'utf8')) ?? {};
    for (const key of ['script', 'logo', 'pages']) {
      const named = config[key];
      if (typeof named !== 'string') continue;
      if (!existsSync(join(configDir, named))) {
        throw new Error(`config.yaml names ${key}: ${named}, but ${join(configDir, named)} doesn't exist.`);
      }
      mkdirSync(dirname(join(outDir, named)), { recursive: true });
      cpSync(join(configDir, named), join(outDir, named), { recursive: true });
    }
  }
  const contextMapConfig = join(configDir, 'context-map', 'config');
  if (existsSync(contextMapConfig)) cpSync(contextMapConfig, join(outDir, 'context-map', 'config'), { recursive: true });
}
