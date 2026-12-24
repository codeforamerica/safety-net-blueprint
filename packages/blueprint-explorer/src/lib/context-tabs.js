/**
 * The header of every page about one context, which the site calls a
 * domain: its name, and a tab for each of its pages, its overview, on the
 * context map, and the pages the other sections write about it, its APIs,
 * data dictionary, events, state machines, rules, annotations,
 * registries, scenarios, playground and docs. It's part of the page, on a light band under
 * the bar across the top, which keeps to the section the page is in
 * (site-tabs.js), as a repository's header and tabs are on GitHub.
 * A context is a domain, so each tab opens its section's page for the
 * domain. The tabs are in the order of the bar's, which has the sections
 * that cover every domain, so a page with the same name in both is the
 * same section's (site-tabs.js).
 *
 * A page's breadcrumbs leave a marked place for it, CONTEXT_TABS
 * (breadcrumb() in html.js), and addContextTabs fills it once the site is
 * built, on the pages that are about a context, with a tab for each of its
 * pages that's there. A site with one context is
 * about it throughout, so its site's own pages, such as Registries, have its
 * row too, with no tab current.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { COLORS } from './theme.js';
import { esc, rulesetLabel, titleBand } from './html.js';
import { pagesUnder } from './paths.js';
import { domainRegistriesPage } from './registries.js';

/** The marked place, filled or not. */
const PLACE = /<!-- context tabs -->[\s\S]*?<!-- \/context tabs -->/;
const END = /<!-- end -->([\s\S]*?)<!-- \/end -->/;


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
    writeFileSync(page, html.replace(PLACE, `<!-- context tabs -->${row(context, tabs, current, end, root)}<!-- /context tabs -->`));
  };
  for (const context of contexts) {
    const tabs = tabsOf(contentDir, context);
    // A tab's page, and the pages under it, such as each of its registries.
    const under = (tab) => [tab.page, ...(tab.under ?? [])].map((page) => join(contentDir, page));
    for (const tab of tabs) for (const page of under(tab)) fill(page, context, tabs, tab);
    // The only context's row on the site's own pages too.
    if (contexts.length === 1 && tabs.length) {
      const own = new Set(tabs.flatMap(under));
      for (const page of pagesUnder(contentDir)) if (!own.has(page)) fill(page, context, tabs, null);
    }
  }
}

/**
 * A context's tabs: its pages that exist, in the order a reader goes through
 * them, each with the pages under it, if any.
 */
function tabsOf(contentDir, { id }) {
  const domain = id.replace(/_/g, '-');
  const tab = (label, page, under) => (existsSync(join(contentDir, page)) ? [{ label, page, ...(under && { under }) }] : []);
  // A folder's pages for the domain, which it names first.
  const pagesOf = (folder) => (existsSync(join(contentDir, folder))
    ? readdirSync(join(contentDir, folder)).filter((f) => f.startsWith(`${domain}-`) && f.endsWith('.html')).sort()
    : []);
  const rules = pagesOf('rules-docs');
  return [
    ...tab('Overview', `context-map/domain_${id}.html`),
    ...tab('APIs', `api-reference/${domain}.html`),
    ...tab('Data dictionary', `data-dictionaries/${domain}.html`),
    ...tab('Events', `event-catalog/${domain}.html`),
    ...tab('State machines', `state-machine-docs/${domain}.html`),
    ...rules.map((f) => ({ label: rules.length > 1 ? `Rules: ${rulesetLabel(f.slice(domain.length + 1, -'.html'.length))}` : 'Rules', page: `rules-docs/${f}` })),
    ...tab('Annotations', `annotations-explorer/${domain}.html`),
    // Each registry's page is named for the domain that defines it (registries.js).
    ...tab('Registries', `annotations-explorer/${domainRegistriesPage(domain)}`, pagesOf('annotations-explorer').map((f) => `annotations-explorer/${f}`)),
    // The scenarios about it and the demos its package offers, as the bar's
    // Scenarios and Playground have every context's.
    ...tab('Scenarios', `scenarios/${domain}.html`),
    ...tab('Playground', `playground/${domain}.html`),
    // The doc its package names for it, its design (package-docs.js).
    ...docOf(contentDir, domain),
  ];
}

/**
 * A context's doc: the page named for it at the top of its package's docs, as
 * intake-architecture.md or transcription.md, which the Docs section lists
 * under Domains (package-docs.js).
 */
function docOf(contentDir, domain) {
  const docs = join(contentDir, 'docs');
  if (!existsSync(docs)) return [];
  const names = [`${domain}-architecture.html`, `${domain}.html`];
  const page = pagesUnder(docs).map((path) => relative(contentDir, path).split(sep).join('/'))
    .filter((path) => path.split('/').length === 3 && names.includes(path.split('/').pop()))
    .sort((a, b) => names.indexOf(a.split('/').pop()) - names.indexOf(b.split('/').pop()))[0];
  return page ? [{ label: 'Docs', page }] : [];
}

/**
 * The header on a page, from its folder `root` away from the site's: the
 * context's name, which the contexts' map leads back to, with what the page
 * put at its end, and its tabs under it; `current` is the context's tab the
 * page is, if any.
 */
function row(context, tabs, current, end, root) {
  const link = (tab) => {
    const on = tab === current;
    const style = on
      ? `color:${COLORS.darkBlue};border-bottom-color:${COLORS.darkBlue};font-weight:700;`
      : `color:${COLORS.textLight};border-bottom-color:transparent;`;
    return `<a href="${root}${tab.page}"${on ? ' aria-current="page"' : ''} style="${style}border-bottom-width:3px;border-bottom-style:solid;padding:0.45rem 0.1rem;text-decoration:none;white-space:nowrap;">${esc(tab.label)}</a>`;
  };
  return titleBand({
    title: context.label,
    label: `<a href="${root}index.html" style="color:inherit;text-decoration:none;">Domain</a>`,
    end: `<!-- end -->${end}<!-- /end -->`,
    below: `<nav class="context-tabs" aria-label="${esc(context.label)}" style="display:flex;gap:1.25rem;overflow-x:auto;font-size:13px;margin-top:0.25rem;">${tabs.map(link).join('')}</nav>`,
  });
}
