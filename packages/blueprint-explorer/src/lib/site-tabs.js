/**
 * The bar across the top of every page: the site's logo and name, which go
 * home; the tabs, the views that cover every context, the contexts first,
 * which the home page maps; and at its end the repository's link and the
 * page's controls, such as Try it.
 *
 * A page's header leaves a marked place for it, SITE_TABS (breadcrumb() in
 * html.js), and addSiteTabs fills it once the site is built, with a tab for
 * each section that's there. It runs again when a portal adds its sections
 * (portal.js), so their tabs appear then. It runs after addContextTabs, so a
 * page about a domain is under the tab with the same name as its own tab in
 * the domain's header, such as APIs, and under Domains when there's none, as
 * for its state machines. A site with one domain has no Domains tab, and no
 * APIs, Data dictionary or Events, which its own tabs cover.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { COLORS, FONT } from './theme.js';
import { esc } from './html.js';
import { pagesUnder } from './paths.js';

/** The marked place, filled or not. */
const PLACE = /<!-- site tabs -->[\s\S]*?<!-- \/site tabs -->/;

/** The tabs, in order, each with the page it opens. */
const TABS = [
  // The home page is the map of the contexts, and each context's pages are in context-map.
  { label: 'Domains', page: 'index.html', section: 'context-map' },
  { label: 'APIs', page: 'api-reference/index.html' },
  { label: 'Data dictionary', page: 'data-dictionaries/index.html' },
  { label: 'Events', page: 'event-catalog/index.html' },
  { label: 'Registries', page: 'annotations-explorer/index.html' },
  { label: 'Scenarios', page: 'scenarios/index.html' },
  { label: 'Playground', page: 'playground/index.html' },
  { label: 'Docs', page: 'docs/index.html' },
];

/** Where a page's controls go, such as Try it and the environment, at the bar's end. */
export const PAGE_CONTROLS = 'page-controls';

/**
 * Fill the bar on every page of a built site, with the sections it has.
 *
 * @param {string} contentDir - The built site
 * @param {{ name: string, logo?: string, repository?: string|null }} settings - The site's: its
 *   name and logo begin the bar, and its repository's link, from the set's package.json, ends it
 */
export function addSiteTabs(contentDir, settings) {
  // A site with one context opens on it (hub.js), so it has no list of contexts.
  const contexts = existsSync(join(contentDir, 'context-map'))
    ? readdirSync(join(contentDir, 'context-map')).filter((f) => /^domain_.+\.html$/.test(f)).length
    : 0;
  const tabs = TABS.filter((tab) => existsSync(join(contentDir, tab.page)) && !(tab.section === 'context-map' && contexts === 1));
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (!PLACE.test(html)) continue;
    const parts = relative(contentDir, page).split(sep);
    // A page about a domain, one of its tabs (context-tabs.js), is under the
    // tab of the same name, and under Domains when there's none.
    const contextRow = html.match(/<nav class="context-tabs"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const ownTab = contextRow.match(/aria-current="page"[^>]*>([^<]*)</)?.[1];
    const same = ownTab && tabs.find((tab) => tab.label === ownTab);
    const section = ownTab ? (same ? same.section ?? same.page.split('/')[0] : 'context-map') : parts.length > 1 ? parts[0] : null;
    const bar = tabsBar(tabs, '../'.repeat(parts.length - 1), section, settings);
    writeFileSync(page, html.replace(PLACE, `<!-- site tabs -->${bar}<!-- /site tabs -->`));
  }
}

/**
 * @param {Array<{ label: string, page: string, section?: string }>} tabs
 * @param {string} root - The site's root, from the page
 * @param {string|null} section - The page's section folder; none on the home page
 * @param {{ name: string, logo?: string, repository?: string|null }} settings
 */
function tabsBar(tabs, root, section, { name, logo, repository }) {
  const link = (tab) => {
    const own = tab.section ?? tab.page.split('/')[0];
    const on = section === own || (section === null && tab.page === 'index.html');
    const style = on
      ? `color:${COLORS.white};background:rgba(255,255,255,0.15);font-weight:700;`
      : `color:${COLORS.lightBlue};`;
    return `<a href="${root}${tab.page}"${on ? ' aria-current="page"' : ''} style="${style}border-radius:4px;padding:0.25rem 0.6rem;text-decoration:none;white-space:nowrap;">${tab.label}</a>`;
  };
  const mark = logo ? `<img src="${root}${esc(logo)}" alt="" style="height:20px;width:auto;">` : '';
  const home = `<a href="${root}index.html" style="color:${COLORS.white};font-weight:800;text-decoration:none;margin-right:0.75rem;white-space:nowrap;display:flex;align-items:center;gap:0.5rem;">${mark}${esc(name)}</a>`;
  const source = repository ? `<a href="${esc(repository)}" style="color:${COLORS.lightBlue};text-decoration:none;font-size:12px;">GitHub</a>` : '';
  return `<nav class="site-tabs" aria-label="${esc(name)}" style="background:${COLORS.darkBlue};border-bottom:3px solid ${COLORS.midBlue};padding:0.4rem 1rem;display:flex;align-items:center;gap:0.25rem;font-size:13px;font-family:${FONT};">${home}<div style="display:flex;gap:0.25rem;overflow-x:auto;">${tabs.map(link).join('')}</div><span class="${PAGE_CONTROLS}" style="margin-left:auto;display:flex;align-items:center;gap:0.5rem;">${source}</span></nav>`;
}
