/**
 * The row of tabs on every page about one context: its overview, on the
 * context map, and the pages the other sections write about it, its
 * reference, state machines, events, rules, data dictionary, annotations and
 * web components.
 * A context is a domain, so each tab opens its section's page for the
 * domain. Registries, which annotations cite across contexts, are the
 * site's, not a context's.
 *
 * A page's breadcrumbs leave a marked place for it, CONTEXT_TABS
 * (breadcrumb() in html.js), and addContextTabs fills it once the site is
 * built, on the pages that are about a context, with a tab for each of its
 * pages that's there. A context's overview also lists them in its side menu,
 * in the place it marks with CONTEXT_LINKS. A site with one context is
 * about it throughout, so its site's own pages, such as Registries, have its
 * row too, with no tab current.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { COLORS, FONT } from './theme.js';
import { esc, rulesetLabel } from './html.js';
import { pagesUnder } from './paths.js';

/** The marked place, filled or not. */
const PLACE = /<!-- context tabs -->[\s\S]*?<!-- \/context tabs -->/;
const END = /<!-- end -->([\s\S]*?)<!-- \/end -->/;

/** Where a context's overview lists the same pages in its side menu. */
export const CONTEXT_LINKS = '<!-- context links --><!-- /context links -->';
const LINKS_PLACE = /<!-- context links -->[\s\S]*?<!-- \/context links -->/;

/**
 * Fill the row of tabs on each page about a context.
 *
 * @param {string} contentDir - The built site
 * @param {Array<{ id: string, label: string }>} contexts - The contexts, as
 *   the context map has them (resolve-config.js, domainsFromContracts)
 */
export function addContextTabs(contentDir, contexts) {
  const fill = (page, context, tabs, current) => {
    const html = readFileSync(page, 'utf8');
    const place = html.match(PLACE)?.[0];
    if (!place) return;
    const end = place.match(END)?.[1] ?? '';
    const root = '../'.repeat(relative(contentDir, page).split(sep).length - 1);
    writeFileSync(page, html
      .replace(PLACE, `<!-- context tabs -->${row(context, tabs, current, end, root)}<!-- /context tabs -->`)
      .replace(LINKS_PLACE, `<!-- context links -->${menu(context, tabs, current)}<!-- /context links -->`));
  };
  for (const context of contexts) {
    const tabs = tabsOf(contentDir, context);
    for (const tab of tabs) fill(join(contentDir, tab.page), context, tabs, tab);
    // The only context's row on the site's own pages too.
    if (contexts.length === 1 && tabs.length) {
      const own = new Set(tabs.map((tab) => join(contentDir, tab.page)));
      for (const page of pagesUnder(contentDir)) if (!own.has(page)) fill(page, context, tabs, null);
    }
  }
}

/** A context's tabs: its pages that exist, in the order a reader goes through them. */
function tabsOf(contentDir, { id }) {
  const domain = id.replace(/_/g, '-');
  const tab = (label, page) => (existsSync(join(contentDir, page)) ? [{ label, page }] : []);
  const rulesDir = join(contentDir, 'rules-docs');
  const rules = existsSync(rulesDir)
    ? readdirSync(rulesDir).filter((f) => f.startsWith(`${domain}-`) && f.endsWith('.html')).sort()
    : [];
  return [
    ...tab('Overview', `context-map/domain_${id}.html`),
    ...tab('Reference', `api-reference/${domain}.html`),
    ...tab('State machines', `state-machine-docs/${domain}.html`),
    ...tab('Events', `event-catalog/${domain}.html`),
    ...rules.map((f) => ({ label: rules.length > 1 ? `Rules: ${rulesetLabel(f.slice(domain.length + 1, -'.html'.length))}` : 'Rules', page: `rules-docs/${f}` })),
    ...tab('Data dictionary', `data-dictionaries/${domain}.html`),
    ...tab('Annotations', `annotations-explorer/${domain}.html`),
    ...tab('Components', `web-components/${domain}.html`),
  ];
}

/**
 * The row on a page, from its folder `root` away from the site's, ending with
 * what the page put there; `current` is the context's tab the page is, if any.
 */
function row(context, tabs, current, end, root) {
  const link = (tab) => {
    const on = tab === current;
    const style = on
      ? `color:${COLORS.white};border-bottom-color:${COLORS.white};font-weight:700;`
      : `color:${COLORS.lightBlue};border-bottom-color:transparent;`;
    return `<a href="${root}${tab.page}"${on ? ' aria-current="page"' : ''} style="${style}border-bottom-width:2px;border-bottom-style:solid;padding:0.35rem 0.1rem;text-decoration:none;white-space:nowrap;">${esc(tab.label)}</a>`;
  };
  return `<nav class="context-tabs" aria-label="${esc(context.label)}" style="background:${COLORS.darkBlue};padding:0.25rem 1.25rem 0;display:flex;align-items:center;gap:1.1rem;overflow-x:auto;font-size:13px;font-family:${FONT};border-bottom:1px solid rgba(255,255,255,0.12);"><span style="color:${COLORS.white};font-weight:800;white-space:nowrap;">${esc(context.label)}</span>${tabs.map(link).join('')}<span class="context-end" style="margin-left:auto;display:flex;align-items:center;gap:10px;padding-bottom:0.25rem;font-size:11px;color:rgba(255,255,255,0.55);white-space:nowrap;"><!-- end -->${end}<!-- /end --></span></nav>`;
}

/** The same pages as a section of a side menu (layout.js's nav-section). */
function menu(context, tabs, current) {
  const link = (tab) => `<a class="nav-link${tab === current ? ' nav-active' : ''}" href="../${tab.page}">${esc(tab.label)}</a>`;
  return `<div class="nav-section"><div class="nav-section-label">${esc(context.label)}</div>${tabs.map(link).join('')}</div>`;
}
