/**
 * Build an explorer site from a build: every section, or one with `only`,
 * leaving out the sections the settings hide. It's the documentation of the
 * contracts, the same for every environment, as the Twelve-Factor App's build
 * is, with nothing that runs them. A portal adds that from releases
 * (portal.js): the mock, Try it, Scenarios and the playground. Until then,
 * what a page marks as running the contracts, such as a link to Scenarios, is
 * removed when it loads.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SECTIONS, folderOf, hiddenDomains, hiddenResources, hiddenSections } from './lib/config.js';
import { resourcesOf } from './lib/api-pages.js';
import { domainName } from './lib/names.js';
import { pagesUnder, setRepository } from './lib/paths.js';
import { packagesWithSettings, settingFiles } from './lib/package-settings.js';
import { HIDDEN_SECTIONS_ID, unlinkHidden } from './lib/hidden-sections.js';
import { addSiteMenu, domainPages, pagesOfItems } from './lib/site-menu.js';
import { domainsFromContracts } from './context-map/resolve-config.js';
import { build as buildContextMap } from './context-map/build.js';
import { build as buildDataDictionaries } from './data-dictionaries/build.js';
import { build as buildRulesDocs } from './rules-docs/build.js';
import { build as buildEventCatalog } from './event-catalog.js';
import { build as buildApiReference } from './api-reference.js';
import { build as buildHub } from './hub.js';
import { build as buildPackageDocs } from './package-docs.js';

/** The sections a portal adds, which run the contracts in the page (portal.js). */
export const PORTAL_SECTIONS = ['scenarios', 'playground'];

/**
 * The resource pages the settings hide (domains.NAME.resources.NAME.hide),
 * by their paths in the site.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @returns {string[]}
 * @throws {Error} When the settings name a domain the set doesn't have, or a resource its domain doesn't have
 */
function hiddenResourcePages(docs, config) {
  const domains = domainsFromContracts(docs).map((context) => domainName(context.id));
  const unknown = Object.keys(config.domains ?? {}).filter((name) => !domains.includes(name));
  if (unknown.length) {
    throw new Error(`The Explorer's settings name domain ${unknown.join(', ')} (domains), but the set has no such domain. Its domains: ${domains.join(', ')}.`);
  }
  const resources = resourcesOf(docs.filter((doc) => doc.type === 'openapi'));
  return hiddenResources(config).map(([domain, name]) => {
    const found = resources.find((resource) => resource.domain === domain && resource.name === name);
    if (found) return `api-reference/${found.page}.html`;
    const its = resources.filter((resource) => resource.domain === domain).map((resource) => resource.name);
    throw new Error(`The Explorer's settings hide resource ${name} (domains.${domain}.resources), but ${domain} has no such resource. Its resources: ${its.join(', ') || 'none'}.`);
  });
}

/**
 * The pages, and lists beside them, that the sections name for a domain:
 * `DOMAIN.html`, `DOMAIN.json` or `DOMAIN-….html` in a section's folder, such
 * as event-catalog/transcription.html or api-reference/transcription-transcripts.html.
 */
function namedFor(outDir, domain) {
  const owned = (file) => file === `${domain}.html` || file === `${domain}.json` || (file.startsWith(`${domain}-`) && file.endsWith('.html'));
  return SECTIONS.map(folderOf).filter((folder) => existsSync(join(outDir, folder)))
    .flatMap((folder) => readdirSync(join(outDir, folder)).filter(owned).map((file) => `${folder}/${file}`));
}

/**
 * Finish a built site: leave out the domains and resources the settings hide,
 * then the home page, which has a card for each domain left, the menu on every
 * page, and links into what's hidden, as plain text. Run again when a portal
 * adds its sections (portal.js).
 *
 * @param {{ outDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} site
 * @throws {Error} When the settings name a domain or resource the set doesn't have
 */
export function finishSite({ outDir, docs, config }) {
  const contexts = domainsFromContracts(docs);
  const hidden = hiddenDomains(config);
  const nameOf = (context) => domainName(context.id);
  // A hidden domain's pages: those the menu lists and every other page a
  // section names for it, such as its events page, but its package's docs,
  // which are the Docs section's to show (sections.docs.packages); and each
  // hidden resource's page.
  const hiddenPages = [...new Set([...contexts.filter((context) => hidden.includes(nameOf(context)))
    .flatMap((context) => [...pagesOfItems(domainPages(outDir, context)), ...namedFor(outDir, nameOf(context))])
    .filter((page) => !page.startsWith('docs/')), ...hiddenResourcePages(docs, config)])];
  for (const page of hiddenPages) rmSync(join(outDir, page), { force: true });
  buildHub({ contentDir: outDir, docs, config });
  addSiteMenu(outDir, contexts.filter((context) => !hidden.includes(nameOf(context))), config);
  unlinkHiddenSections(outDir, [...hiddenSections(config).map(folderOf), ...hiddenPages]);
}

/**
 * On every page, links into a hidden section as plain text. A page that runs
 * the mock also gets the hidden sections, for what it draws itself.
 *
 * @param {string} outDir - The built site
 * @param {string[]} hidden - The hidden sections' folders, and hidden pages, by their paths in the site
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
 * @param {string|null} [options.only] - Build this section only, then the hub
 * @returns {Promise<void>}
 * @throws {Error} When `only` names no section or a hidden one, a file the settings name is missing, or they name a domain or resource the set doesn't have
 */
export async function siteFrom({ docs, config: settings, configDir, outDir, only = null }) {
  // With the set's repository, from its package.json, which the site links to.
  const config = { name: 'Blueprint', ...settings, repository: setRepository(docs) };
  if (only && !SECTIONS.includes(only)) throw new Error(`No section named ${only}. The sections: ${SECTIONS.join(', ')}.`);
  const hide = hiddenSections(config);
  if (only && hide.includes(only)) throw new Error(`${only} is hidden in the Explorer's settings (sections.${only}.hide), so it isn't built.`);
  if (configDir !== outDir) copyNamed(config, docs, configDir, outDir);

  if (only && PORTAL_SECTIONS.includes(only)) throw new Error(`${only} is a portal's (blueprint-portal), not the documentation's.`);
  const wanted = (section) => !hide.includes(section) && (!only || only === section);
  const contentDir = outDir;
  // A hidden section's pages from an earlier build don't ship.
  for (const section of hide) rmSync(join(outDir, folderOf(section)), { recursive: true, force: true });
  if (wanted('data-dictionary')) await buildDataDictionaries({ contentDir, docs, config });
  // After the data dictionaries, which a context's overview links into.
  if (wanted('overview')) buildContextMap({ contentDir, docs, config });
  if (wanted('rules')) buildRulesDocs({ contentDir, docs });
  if (wanted('events')) buildEventCatalog({ contentDir, docs, config });
  if (wanted('api-reference')) await buildApiReference({ contentDir, docs, config });
  if (wanted('docs')) buildPackageDocs({ contentDir, docs, config });
  // The home page last, so it can scan every page's output.
  finishSite({ outDir, docs, config });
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
