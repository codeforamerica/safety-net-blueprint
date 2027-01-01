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
import { DOMAIN_PAGES, SECTIONS, folderOf, hidePaths, hiddenDomains, hiddenSections, menuName, siteSettings } from './lib/config.js';
import { resourcesOf } from './lib/api-pages.js';
import { domainName } from './lib/names.js';
import { pagesUnder, setRepository } from './lib/paths.js';
import { packagesWithSettings, settingFiles } from './lib/package-settings.js';
import { HIDDEN_SECTIONS_ID, unlinkHidden } from './lib/hidden-sections.js';
import { addSiteMenu, domainPages, linksOf, pagesOfItems } from './lib/site-menu.js';
import { brokenLinks } from './lib/site-pages.js';
import { domainsFromContracts } from './context-map/resolve-config.js';
import { build as buildContextMap } from './context-map/build.js';
import { build as buildDataDictionaries } from './data-dictionaries/build.js';
import { build as buildRulesDocs } from './rules-docs/build.js';
import { build as buildEventCatalog } from './event-catalog.js';
import { build as buildApiReference } from './api-reference.js';
import { build as buildHub } from './hub.js';
import { build as buildPackageDocs, DOMAIN_FOLDERS } from './package-docs.js';

/** The sections a portal adds, which run the contracts in the page (portal.js). */
export const PORTAL_SECTIONS = ['scenarios', 'playground'];

/**
 * What the menu hides of the domains (menu, autogenerate: domains, hide), by
 * their paths in the site: a hidden domain's pages, those the menu lists and
 * every other page a section names for it, such as its events page; each
 * page of a domain's the menu names, and what's under it; and each hidden
 * resource's page. A path with * for its domain is every domain's. The
 * domains' menu items without them, by domain, and the pages that are
 * places on a page the rest of which stays, such as one guide, by their
 * links, for the menu to leave out.
 *
 * @param {string} outDir - The built site
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @param {'site'|'portal'|null} check - Whether a path that names nothing
 *   fails, for the pages just built: the documentation's when the site is
 *   built, the portal's (Guides, Playground) when a portal adds them
 * @returns {{ pages: string[], links: string[] }}
 * @throws {Error} When checking and a path names nothing the menu has
 */
function hiddenOfDomains(outDir, docs, config, check) {
  const checking = (page) => check && (check === 'portal') === PORTAL_SECTIONS.includes(DOMAIN_PAGES[page]);
  const contexts = domainsFromContracts(docs);
  const names = contexts.map((context) => domainName(context.id));
  const pages = new Set();
  const links = new Set();
  const resources = resourcesOf(docs.filter((doc) => doc.type === 'openapi'));
  for (const path of hidePaths(config, 'domains')) {
    const said = `The Explorer's menu hides ${path.join('/')} (autogenerate: domains)`;
    const [domain, page, inside] = path;
    if (domain !== '*' && !names.includes(domain)) throw new Error(`${said}, but the set has no domain ${domain}. Its domains: ${names.join(', ')}.`);
    if (path.length > 3) throw new Error(`${said}, but the menu goes only as deep as a domain's page and what's in it, such as platform/resources/metrics.`);
    // Where the menu has none of it: in that domain, or, with *, in any.
    const nowhere = `${said}, but ${domain === '*' ? "no domain's menu has" : `${domain}'s menu has no`} ${path.slice(1).join('/')}`;
    const which = contexts.filter((context) => domain === '*' || domainName(context.id) === domain);
    if (!page) {
      // A whole domain: its pages. Its docs aren't built (package-docs.js).
      for (const context of which) {
        for (const each of [...pagesOfItems(domainPages(outDir, context)), ...namedFor(outDir, domainName(context.id))]) if (!each.startsWith('docs/')) pages.add(each);
      }
      continue;
    }
    if (!(page in DOMAIN_PAGES)) throw new Error(`${said}, but a domain has no ${page} in the menu. A domain's: ${Object.keys(DOMAIN_PAGES).join(', ')}.`);
    // A section every domain leaves out isn't built (hiddenSections).
    if (domain === '*' && !inside && DOMAIN_PAGES[page]) continue;
    // A domain's docs, or one of its folders, aren't built (package-docs.js).
    if (page === 'docs') {
      const folders = DOMAIN_FOLDERS.map(({ folder }) => folder);
      if (inside && !folders.includes(inside)) throw new Error(`${said}, but a domain's Docs has only its doc and its folders: ${folders.join(', ')}.`);
      continue;
    }
    if (page === 'resources' && inside) {
      const found = which.map((context) => resources.find((resource) => resource.domain === domainName(context.id) && resource.page === `${domainName(context.id)}-${inside}`)).filter(Boolean);
      for (const each of found) pages.add(`api-reference/${each.page}.html`);
      if (checking(page) && !found.length) {
        const its = resources.filter((resource) => domain === '*' || resource.domain === domain).map((resource) => resource.page.slice(resource.domain.length + 1));
        throw new Error(`${said}, but ${domain === '*' ? 'no domain has' : `${domain} has no`} such resource. ${domain === '*' ? 'The' : 'Its'} resources: ${[...new Set(its)].join(', ') || 'none'}.`);
      }
      continue;
    }
    let matched = false;
    for (const context of which) {
      const item = domainPages(outDir, context).find((each) => menuName(each.label) === page);
      if (!item) continue;
      const under = inside ? (item.children ?? []).flatMap(linksOf).filter((child) => menuName(child.label) === inside) : linksOf(item);
      for (const each of under) {
        if (!each.page) continue;
        matched = true;
        // A place on a page leaves the page, and only its link goes.
        if (each.page.includes('#')) links.add(each.page); else pages.add(each.page);
      }
    }
    if (checking(page) && !matched) throw new Error(`${nowhere}.`);
  }
  return { pages: [...pages], links: [...links] };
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
 * @param {{ outDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object, check?: 'site'|'portal'|null }} site -
 *   check: which pages a hide path that names nothing fails for, those just built (hiddenOfDomains)
 * @throws {Error} When the settings name a domain the set doesn't have, or, checking, a part of one it doesn't
 */
export function finishSite({ outDir, docs, config, check = null }) {
  const contexts = domainsFromContracts(docs);
  const hidden = hiddenDomains(config);
  const nameOf = (context) => domainName(context.id);
  const { pages: hiddenPages, links } = hiddenOfDomains(outDir, docs, config, check);
  for (const page of hiddenPages) rmSync(join(outDir, page), { force: true });
  buildHub({ contentDir: outDir, docs, config });
  addSiteMenu(outDir, contexts.filter((context) => !hidden.includes(nameOf(context))), config, links);
  unlinkHiddenSections(outDir, [...hiddenSections(config).map(folderOf), ...hiddenPages]);
  // The site's own pages are written by hand, so their links are checked
  // once the portal has every section to link to.
  if (check === 'portal' && config.pages) {
    const broken = brokenLinks(outDir, config.pages);
    if (broken.length) throw new Error(`The site's own pages link to pages it doesn't have:\n  ${broken.join('\n  ')}`);
  }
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
  const config = { ...siteSettings(settings), repository: setRepository(docs) };
  if (only && !SECTIONS.includes(only)) throw new Error(`No section named ${only}. The sections: ${SECTIONS.join(', ')}.`);
  const hide = hiddenSections(config);
  if (only && hide.includes(only)) throw new Error(`${only} is hidden in the Explorer's menu, so it isn't built.`);
  if (configDir !== outDir) copyNamed(config, docs, configDir, outDir);

  if (only && PORTAL_SECTIONS.includes(only)) throw new Error(`${only} is a portal's (blueprint-portal), not the documentation's.`);
  const wanted = (section) => !hide.includes(section) && (!only || only === section);
  const contentDir = outDir;
  // A hidden section's pages from an earlier build don't ship.
  for (const section of hide) rmSync(join(outDir, folderOf(section)), { recursive: true, force: true });
  if (wanted('data-dictionary')) await buildDataDictionaries({ contentDir, docs, config });
  if (wanted('overview')) buildContextMap({ contentDir, docs, config });
  if (wanted('rules')) buildRulesDocs({ contentDir, docs });
  if (wanted('events')) buildEventCatalog({ contentDir, docs, config });
  if (wanted('api-reference')) await buildApiReference({ contentDir, docs, config });
  if (wanted('docs')) buildPackageDocs({ contentDir, docs, config });
  // The home page last, so it can scan every page's output.
  finishSite({ outDir, docs, config, check: 'site' });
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
