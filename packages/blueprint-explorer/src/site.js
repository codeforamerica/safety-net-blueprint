/**
 * Build an explorer site from a build: every section, or one with `only`,
 * leaving out the sections the settings hide. It's the documentation of the
 * contracts, the same for every environment, as the Twelve-Factor App's build
 * is, with nothing that runs them. A portal adds that from releases
 * (portal.js): the mock, Try it, Scenarios and the playground. Until then,
 * what a page marks as running the contracts, such as a link to Scenarios, is
 * removed when it loads.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SECTIONS } from './lib/config.js';
import { pagesUnder, setRepository } from './lib/paths.js';
import { packagesWithSettings, settingFiles } from './lib/package-settings.js';
import { HIDDEN_SECTIONS_ID, unlinkHidden } from './lib/hidden-sections.js';
import { addSiteTabs } from './lib/site-tabs.js';
import { addContextTabs } from './lib/context-tabs.js';
import { domainsFromContracts } from './context-map/resolve-config.js';
import { build as buildAnnotationsExplorer } from './annotations-explorer/build.js';
import { build as buildContextMap } from './context-map/build.js';
import { build as buildDataDictionaries } from './data-dictionaries/build.js';
import { build as buildStateMachineDocs } from './state-machine-docs/build.js';
import { build as buildRulesDocs } from './rules-docs/build.js';
import { build as buildEventCatalog } from './event-catalog.js';
import { build as buildApiReference } from './api-reference.js';
import { build as buildHub } from './hub.js';
import { build as buildPackageDocs } from './package-docs.js';

/** The sections a portal adds, which run the contracts in the page (portal.js). */
export const PORTAL_SECTIONS = ['scenarios', 'playground'];

/**
 * On every page, links into a hidden section as plain text. A page that runs
 * the mock also gets the hidden sections, for what it draws itself.
 *
 * @param {string} outDir - The built site
 * @param {string[]} hidden
 */
export function unlinkHiddenSections(outDir, hidden) {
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
 * @param {import('@codeforamerica/blueprint-core').Doc[]} options.docs - The build
 * @param {object} options.config - The site's settings (settingsSchema in the explorer's blueprint.yaml)
 * @param {string} options.configDir - The folder of the set's blueprint.yaml, which the files they name are relative to
 * @param {string} options.outDir - Where the site goes
 * @param {string} [options.authoredDir] - The authored pages; defaults to the package's own
 * @param {string|null} [options.only] - Build this section only, then the hub
 * @returns {Promise<void>}
 * @throws {Error} When `only` names no section or a hidden one, or a file the settings name is missing
 */
export async function siteFrom({ docs, config: settings, configDir, outDir, authoredDir, only = null }) {
  // With the set's repository, from its package.json, which the site links to.
  const config = { name: 'Blueprint', ...settings, repository: setRepository(docs) };
  if (only && !SECTIONS.includes(only)) throw new Error(`No section named ${only}. The sections: ${SECTIONS.join(', ')}.`);
  const { hide = [] } = config;
  if (only && hide.includes(only)) throw new Error(`${only} is hidden in the Explorer's settings (hide), so it isn't built.`);
  if (configDir !== outDir) copyNamed(config, docs, configDir, outDir);

  if (only && PORTAL_SECTIONS.includes(only)) throw new Error(`${only} is a portal's (blueprint-portal), not the documentation's.`);
  const wanted = (section) => !hide.includes(section) && (!only || only === section);
  const contentDir = outDir;
  // A hidden section's pages from an earlier build don't ship.
  for (const section of hide) rmSync(join(outDir, section), { recursive: true, force: true });
  if (wanted('annotations-explorer')) buildAnnotationsExplorer({ contentDir, docs, config });
  if (wanted('data-dictionaries')) await buildDataDictionaries({ contentDir, docs, config });
  // After the data dictionaries, which a context's overview links into.
  if (wanted('context-map')) buildContextMap({ contentDir, docs, config });
  if (wanted('state-machine-docs')) buildStateMachineDocs({ contentDir, docs });
  if (wanted('rules-docs')) buildRulesDocs({ contentDir, docs });
  if (wanted('event-catalog')) buildEventCatalog({ contentDir, docs, config });
  if (wanted('api-reference')) await buildApiReference({ contentDir, docs, config });
  if (wanted('docs')) buildPackageDocs({ contentDir, docs, config });
  // The hub is built last, so it can scan every page's output.
  buildHub({ contentDir, authoredDir, docs, config });
  addContextTabs(outDir, domainsFromContracts(docs));
  addSiteTabs(outDir, config);
  unlinkHiddenSections(outDir, hide);
}

/**
 * Copy the files the settings name, relative to the set's blueprint.yaml, to
 * where the site goes, at the same paths: the explorer's own script, logo and
 * pages, and the files the set's settings for its packages name, such as a
 * demo's sample, which a portal's playground gives the demo
 * (lib/package-settings.js).
 */
function copyNamed(config, docs, configDir, outDir) {
  mkdirSync(outDir, { recursive: true });
  const named = [
    ...Object.entries({ script: config.script, logo: config.logo, pages: config.pages }).map(([key, path]) => [`The Explorer's settings name ${key}`, path]),
    ...packagesWithSettings(docs).flatMap((name) => settingFiles(docs, name)
      .map(({ at, path }) => [`The set's settings for ${name} name ${at.join('.')}`, path])),
  ];
  for (const [said, path] of named) {
    if (typeof path !== 'string') continue;
    if (!existsSync(join(configDir, path))) {
      throw new Error(`${said}: ${path}, but ${join(configDir, path)} doesn't exist.`);
    }
    mkdirSync(dirname(join(outDir, path)), { recursive: true });
    cpSync(join(configDir, path), join(outDir, path), { recursive: true });
  }
}
