/**
 * The bar across the top of every page: the site's name, which goes home;
 * the tabs, the views that cover every context, the context map first as the
 * way into each one; and at its end the page's controls, such as Try it.
 * Below it, each page's breadcrumbs lead to its title.
 *
 * A page's header leaves a marked place for it, SITE_TABS (breadcrumb() in
 * html.js, and the home page's header), and addSiteTabs fills it once the
 * site is built, with a tab for each section that's there. It runs again when a portal adds
 * its sections (portal.js), so their tabs appear then.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { COLORS, FONT } from './theme.js';
import { esc } from './html.js';
import { pagesUnder } from './paths.js';

/** The marked place, filled or not. */
const PLACE = /<!-- site tabs -->[\s\S]*?<!-- \/site tabs -->/;

/** The tabs, in order, each with the page it opens. */
const TABS = [
  { label: 'Contexts', page: 'context-map/domains.html' },
  { label: 'APIs', page: 'api-reference/index.html' },
  { label: 'Events', page: 'event-catalog/index.html' },
  { label: 'Scenarios', page: 'scenarios/index.html' },
  { label: 'Annotations', page: 'annotations-explorer/index.html' },
  { label: 'Playground', page: 'playground/conversation.html' },
];

/** Where a page's controls go, such as Try it and the environment, at the bar's end. */
export const PAGE_CONTROLS = 'page-controls';

/**
 * Fill the bar on every page of a built site, with the sections it has.
 *
 * @param {string} contentDir - The built site
 * @param {string} name - The site's name
 */
export function addSiteTabs(contentDir, name) {
  const tabs = TABS.filter((tab) => existsSync(join(contentDir, tab.page)));
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (!PLACE.test(html)) continue;
    const parts = relative(contentDir, page).split(sep);
    const bar = tabsBar(tabs, '../'.repeat(parts.length - 1), parts.length > 1 ? parts[0] : null, name);
    writeFileSync(page, html.replace(PLACE, `<!-- site tabs -->${bar}<!-- /site tabs -->`));
  }
}

/**
 * @param {Array<{ label: string, page: string }>} tabs
 * @param {string} root - The site's root, from the page
 * @param {string|null} section - The page's section folder; none on the home page
 * @param {string} name - The site's name. The home page's header has it, so
 *   there the tabs go in that header, beside it.
 */
function tabsBar(tabs, root, section, name) {
  const link = ({ label, page }) => {
    const on = section === page.split('/')[0];
    const style = on
      ? `color:${COLORS.white};background:rgba(255,255,255,0.15);font-weight:700;`
      : `color:${COLORS.lightBlue};`;
    return `<a href="${root}${page}"${on ? ' aria-current="page"' : ''} style="${style}border-radius:4px;padding:0.25rem 0.6rem;text-decoration:none;white-space:nowrap;">${label}</a>`;
  };
  const links = `<div style="display:flex;gap:0.25rem;overflow-x:auto;">${tabs.map(link).join('')}</div>`;
  if (section === null) {
    return `<nav class="site-tabs" aria-label="${esc(name)}" style="display:flex;align-items:center;margin:0 auto 0 1.5rem;font-size:13px;font-family:${FONT};">${links}</nav>`;
  }
  const home = `<a href="${root}index.html" style="color:${COLORS.white};font-weight:800;text-decoration:none;margin-right:0.75rem;white-space:nowrap;">${esc(name)}</a>`;
  return `<nav class="site-tabs" aria-label="${esc(name)}" style="background:${COLORS.darkBlue};border-bottom:3px solid ${COLORS.midBlue};padding:0.4rem 1rem;display:flex;align-items:center;gap:0.25rem;font-size:13px;font-family:${FONT};">${home}${links}<span class="${PAGE_CONTROLS}" style="margin-left:auto;display:flex;align-items:center;gap:0.5rem;"></span></nav>`;
}
