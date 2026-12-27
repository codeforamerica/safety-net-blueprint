/**
 * The site's navigation, on every page once the site is built:
 *
 * - **The bar across the top:** the site's logo and name, which go home, and
 *   at its end the repository's link and the page's controls, such as Try it.
 * - **One menu down the left,** the same on every page: the site's own pages;
 *   each domain, its name folding its pages open and closed, open on its own
 *   pages, with its Guides (its scenarios), its Resources (each resource's
 *   and registry's page) and its Rules (its rulesets) folding open and
 *   closed in it, the set's own domains first and the platform, the
 *   framework's, last; Docs; then the site's own pages in groups, a
 *   subfolder of its pages folder each. The page's own menu, such as an
 *   API's operations, goes under its item.
 * - **A line of breadcrumbs** at the top of every page but the home page,
 *   back to it. A domain's pages have a header with its name under it.
 *
 * Pages leave marked places for them (html.js and layout.js), and
 * addSiteMenu fills them once the site is built. It runs again when a
 * portal adds its sections (portal.js), so their items appear then.
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { COLORS, FONT } from './theme.js';
import { CRUMBS_STYLE, esc, rulesetLabel, titleBand } from './html.js';
import { cardsHtml } from './cards.js';
import { pagesUnder } from './paths.js';
import { domainName } from './names.js';
import { menuPageNames } from './site-pages.js';
import { DOCS_SECTIONS, DOMAIN_DOCS } from '../package-docs.js';
import { PLATFORM } from '../context-map/resolve-config.js';

/** The marked places, filled or not. */
const BAR = /<!-- site bar -->[\s\S]*?<!-- \/site bar -->/;
const HEADER = /<!-- context header -->[\s\S]*?<!-- \/context header -->/;
const END = /<!-- end -->([\s\S]*?)<!-- \/end -->/;
const MENU = /<!-- site menu -->[\s\S]*?<!-- \/site menu -->/;
const PAGE_MENU = /<!-- page menu -->([\s\S]*?)<!-- \/page menu -->/;
const HOME_CRUMB = /<!-- home crumb -->[\s\S]*?<!-- \/home crumb -->/;
const CRUMBS = /<!-- crumbs -->[\s\S]*?<!-- \/crumbs -->/;
const EMPTY_CRUMBS = '<!-- crumbs --><!-- /crumbs -->';
const CARDS = /<!-- domain cards -->[\s\S]*?<!-- \/domain cards -->/;

/** On a domain's overview, where a card for each of its other pages goes. */
export const DOMAIN_CARDS = '<!-- domain cards --><!-- /domain cards -->';

/** Where a page's controls go, such as Try it and the environment, at the bar's end. */
export const PAGE_CONTROLS = 'page-controls';

const DOCS = { label: 'Docs', page: 'docs/index.html' };

/** The home page, as the menu lists it. */
const HOME = { label: 'Home', page: 'index.html' };

/**
 * The Docs at the menu's end, as a fold, as a domain is: its page first, as
 * Overview, then its sections, as the Docs section lists them beside its docs
 * (package-docs.js), each with every page in it.
 */
function docsFold(contentDir) {
  const list = join(contentDir, 'docs', DOCS_SECTIONS);
  if (!existsSync(list)) return [];
  const sections = JSON.parse(readFileSync(list, 'utf8'))
    .map(({ label, page, pages }) => ({ label, page: `docs/${page}`, pages: pages.map((each) => `docs/${each}`), parent: DOCS.label }));
  return [{ ...DOCS, items: [{ label: 'Overview', page: DOCS.page, parent: DOCS.label }, ...sections] }];
}

/**
 * Fill the bar, the menu and the breadcrumbs on every page of a built site.
 *
 * @param {string} contentDir - The built site
 * @param {Array<{ id: string, label: string }>} contexts - The domains, as
 *   the context map has them (resolve-config.js, domainsFromContracts)
 * @param {{ name: string, logo?: string, repository?: string|null, pages?: string, menu: object[] }} settings - The
 *   site's: its name and logo begin the bar, its repository's link ends it, and its menu (menu) says
 *   what's in the menu, in order
 * @param {string[]} [hiddenLinks] - Places on a page the menu leaves out, such as a guide: their links
 */
export function addSiteMenu(contentDir, contexts, settings, hiddenLinks = []) {
  // The set's own domains first, then the platform.
  const ordered = [...contexts.filter((c) => c.id !== PLATFORM), ...contexts.filter((c) => c.id === PLATFORM)];
  const shown = (item) => !hiddenLinks.includes(item.page);
  const domains = ordered.map((context) => ({
    context,
    items: domainPages(contentDir, context)
      .map((item) => (item.children ? { ...item, children: item.children.filter(shown) } : item))
      .filter((item) => (item.children ? item.children.length : shown(item))),
  })).filter((d) => d.items.length);
  const ownPage = (name) => ({ label: titleOfPage(join(contentDir, settings.pages, `${name}.html`)), page: `${settings.pages}/${name}.html` });

  // The menu, as items: { label, page, items? } or { group, items }, in the order the settings give.
  const menu = (settings.menu ?? []).flatMap((entry) => {
    if (typeof entry === 'string') return [ownPage(entry)];
    if (entry.label) return [{ group: entry.label, items: entry.items.map(ownPage) }];
    if (entry.autogenerate === 'domains') {
      return domains.map(({ context, items }) => ({ label: context.label, page: (items[0].children?.[0] ?? items[0]).page, items, context }));
    }
    if (entry.autogenerate === 'docs') return docsFold(contentDir);
    if (entry.autogenerate === 'home') return [HOME];
    return [];
  });

  for (const page of pagesUnder(contentDir)) {
    let html = readFileSync(page, 'utf8');
    const path = relative(contentDir, page).split(sep).join('/');
    const root = '../'.repeat(path.split('/').length - 1);
    const here = whereIs(path, menu);

    if (BAR.test(html)) html = html.replace(BAR, () => `<!-- site bar -->${bar(root, settings)}<!-- /site bar -->`);
    if (HOME_CRUMB.test(html)) html = html.replace(HOME_CRUMB, () => `<!-- home crumb -->${homeCrumb(root, settings)}<!-- /home crumb -->`);
    // A domain's page has its header's breadcrumbs instead of the page's own,
    // and a page that gave none, other than the home page, has its place in the menu's.
    // Where the page leaves an empty place for them, as the layout does at the top of its column (layout.js), they go there; else after the bar.
    if (here?.domain) html = html.replace(CRUMBS, '<!-- crumbs --><!-- /crumbs -->');
    else if (path !== 'index.html' && here && BAR.test(html) && !/<!-- crumbs -->(?!<!-- \/crumbs -->)/.test(html)) {
      // A page in a fold, such as a section of the Docs, under the fold, which goes to the fold's page.
      const fold = here.top && here.top.page !== here.item.page
        ? `<a href="${root}${here.top.page}">${esc(here.top.label)}</a>${SEPARATOR}<span>${esc(here.item.label)}</span>`
        : `<span>${esc((here.top ?? here.item).label)}</span>`;
      const crumbs = `<!-- crumbs --><div class="page-crumbs" style="${CRUMBS_STYLE}">${homeCrumb(root, settings)}${fold}</div><!-- /crumbs -->`;
      html = html.includes(EMPTY_CRUMBS) ? html.replace(EMPTY_CRUMBS, () => crumbs) : html.replace(BAR, (filled) => `${filled}${crumbs}`);
    }
    if (HEADER.test(html)) {
      const end = html.match(HEADER)[0].match(END)?.[1] ?? '';
      // A page under a menu item, such as a resource's under APIs, by its own name, from its title.
      const own = here?.item.page !== path ? html.match(/<title>[^<]*\u2014\s*([^<]+?)\s*<\/title>/)?.[1] ?? null : null;
      // A page with a title of its own, such as a doc, has only the way back above it.
      const titled = html.replace(HEADER, '').includes('class="title-band"');
      html = html.replace(HEADER, () => `<!-- context header -->${here?.domain ? contextHeader(here, root, settings, end, own, titled) : ''}<!-- /context header -->`);
    }
    // On a domain's overview, its other pages as cards, a fold's opening its
    // first page and naming them all.
    if (here?.domain && CARDS.test(html)) {
      const others = here.domain.items.filter((item) => item !== here.item);
      html = html.replace(CARDS, () => `<!-- domain cards -->${cardsHtml(others.map((item) => ({
        label: item.label,
        href: `${root}${(item.children?.[0] ?? item).page}`,
        about: item.children ? `${item.children.map((child) => child.label).join(', ')}.` : '',
      })))}<!-- /domain cards -->`);
    }
    if (MENU.test(html)) {
      // The page's own menu, beside the site's on a page just built and in it once it's been filled,
      // which a portal does again (portal.js).
      const pageMenu = html.match(PAGE_MENU)?.[1] ?? '';
      html = html.replace(PAGE_MENU, '')
        .replace(MENU, () => `<!-- site menu -->${render(menu, here, root, pageMenu)}<!-- /site menu -->`);
    }
    writeFileSync(page, html);
  }
}

/**
 * A domain's items, in the order a reader goes through them: what it is, its
 * Guides, the scenarios that show it working, its Resources, each resource's
 * and registry's API reference, its Rules, how its decisions are made, its
 * data dictionary, its demos and its doc. Each item is one kind of page.
 * Guides, Resources and Rules are folds with no page of their own:
 * `{ label, children }`, each child a page, named for what it is, such as a
 * ruleset.
 */
export function domainPages(contentDir, { id }) {
  const domain = domainName(id);
  const item = (label, page) => (existsSync(join(contentDir, page)) ? [{ label, page }] : []);
  const fold = (label, children) => (children.length ? [{ label, children: children.map((child) => ({ ...child, parent: label })) }] : []);
  const rules = existsSync(join(contentDir, 'rules-docs'))
    ? readdirSync(join(contentDir, 'rules-docs')).filter((f) => f.startsWith(`${domain}-`) && f.endsWith('.html')).sort()
    : [];
  return [
    ...item('Overview', `context-map/domain_${id}.html`),
    ...fold('Guides', guidesOf(contentDir, domain)),
    ...fold('Resources', referenceOf(contentDir, domain)),
    ...fold('Rules', rules.map((f) => ({ label: rulesetLabel(f.slice(domain.length + 1, -'.html'.length)), page: `rules-docs/${f}` }))),
    ...item('Data dictionary', `data-dictionaries/${domain}.html`),
    ...item('Playground', `playground/${domain}.html`),
    // The doc its package names for it, its design (package-docs.js).
    ...docOf(contentDir, domain),
  ];
}

/** Every page a domain's items lead to, those in its folds too. */
export const pagesOfItems = (items) => items.flatMap((item) => (item.children ? item.children : [item])).map((item) => pageOf(item.page));

/** A menu item's page, without the place on it a link goes to. */
const pageOf = (page) => page.split('#')[0];

/**
 * A domain's guides: its scenarios, as its Scenarios page offers them
 * (try-it/build.js), each opening that page at it.
 */
function guidesOf(contentDir, domain) {
  const page = `scenarios/${domain}.html`;
  const tours = join(contentDir, 'scenarios', 'tours.json');
  if (!existsSync(join(contentDir, page)) || !existsSync(tours)) return [];
  const config = readFileSync(join(contentDir, page), 'utf8').match(/<script type="application\/json" id="page-config">([\s\S]*?)<\/script>/)?.[1];
  const only = config ? JSON.parse(config).only ?? [] : [];
  const titles = new Map(JSON.parse(readFileSync(tours, 'utf8')).map((tour) => [tour.path, tour.title]));
  return only.map((path) => ({ label: titles.get(path) ?? path, page: `${page}#tour=${encodeURIComponent(path)}` }));
}

/**
 * A domain's resource and registry pages, in the order the API reference
 * lists them, which it writes beside them (api-reference.js).
 */
function referenceOf(contentDir, domain) {
  const list = join(contentDir, 'api-reference', `${domain}.json`);
  return existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')).filter((item) => existsSync(join(contentDir, item.page))) : [];
}

/**
 * A domain's Docs: the doc named for it in its package's docs, as
 * intake-architecture.md, transcription.md or platform.md, with its decisions
 * under it, as the Docs section lists them beside its docs (package-docs.js).
 */
export function docOf(contentDir, domain) {
  const list = join(contentDir, 'docs', DOMAIN_DOCS);
  const found = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8'))[domain] : null;
  return found ? [{ label: 'Docs', page: `docs/${found.page}`, pages: found.pages.map((page) => `docs/${page}`) }] : [];
}

/** A built page's title: its first heading, else its file name. */
function titleOfPage(file) {
  const heading = readFileSync(file, 'utf8').match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  if (heading) return heading.replace(/<[^>]+>/g, '').trim();
  return file.split(sep).pop().replace(/\.html$/, '').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/**
 * Where a page is in the menu: the item it is, or is under, and its domain's
 * item when it's one of a domain's pages.
 */
function whereIs(path, menu) {
  // An item's page, or one under it, as a domain's decisions are under its Docs.
  const under = (item) => pageOf(item.page) === path || Boolean(item.pages?.includes(path));
  const flat = menu.flatMap((item) => (item.group ? item.items : [item]));
  for (const top of flat) {
    if (top.items) {
      // A fold: a domain, or the Docs.
      const item = top.items.flatMap((each) => each.children ?? [each]).find(under);
      if (item) return top.context ? { item, domain: top, top } : { item, top };
    } else if (under(top)) return { item: top };
  }
  // A page in a section's folder, such as one of the docs, is under the section's item.
  const folder = path.includes('/') ? path.split('/')[0] : null;
  const section = folder && flat.find((top) => !top.context && top.page.startsWith(`${folder}/`) && top.page.endsWith('/index.html'));
  return section ? { item: section } : null;
}

/**
 * The menu, from the page at `root` from the site's: a domain's pages show
 * while the page is one of them, and the page's own menu goes under its item.
 */
function render(menu, here, root, pageMenu) {
  const nested = (html, where = 'nav-under') => `<div class="${where}"><!-- page menu -->${html}<!-- /page menu --></div>`;
  const link = (item, className) => {
    const current = here?.item === item;
    const kind = item.kind ? ` <span class="nav-kind">${esc(item.kind)}</span>` : '';
    return `<a class="nav-link ${className}${current ? ' nav-current' : ''}" href="${root}${item.page}"${current ? ' aria-current="page"' : ''}>${esc(item.label)}${kind}</a>${current && placed ? nested(pageMenu) : ''}`;
  };
  // A fold in a domain, such as Guides or Resources: open until it's closed.
  const fold = (item) => `<details class="nav-fold nav-sub" open><summary><span class="nav-link nav-group-item">${esc(item.label)}</span></summary>`
    + `${item.children.map((child) => link(child, 'nav-sub-item')).join('')}</details>`;
  // The page's own menu goes under its item, or after the site's when the menu has no item for it.
  const placed = Boolean(here);
  const html = menu.map((item) => {
    if (item.group) return `<div class="nav-section-label">${esc(item.group)}</div>${item.items.map((each) => link(each, 'nav-top')).join('')}`;
    if (!item.items) return link(item, 'nav-top');
    const open = here?.top === item;
    return `<details class="nav-fold nav-domain"${open ? ' open' : ''}><summary><span class="nav-link nav-group">${esc(item.label)}</span></summary>`
      + `${item.items.map((each) => (each.children ? fold(each) : link(each, 'nav-group-item'))).join('')}</details>`;
  }).join('');
  return `<div class="site-menu">${html}</div>${placed ? '' : nested(pageMenu, 'nav-apart')}`;
}

/**
 * A domain's page's header: the way back home and to the domain, and the
 * page's name, the domain's on its overview. A page under a menu item, such
 * as a resource's page under APIs, has the item in the way back and its own
 * name.
 *
 * @param {string|null} own - A page under an item: its own name
 * @param {boolean} [titled] - Whether the page has its own title, so the header is the way back only
 */
function contextHeader(here, root, settings, end, own = null, titled = false) {
  const { domain, item } = here;
  const steps = [
    `<a href="${root}index.html">${esc(settings.name)}</a>`,
    `<a href="${root}${domain.page}">${esc(domain.label)}</a>`,
    // A page in a fold, under the fold's name, which isn't a page.
    ...(item.parent ? [`<span>${esc(item.parent)}</span>`] : []),
    own ? `<a href="${root}${item.page}">${esc(item.label)}</a>` : `<span>${esc(item.label)}</span>`,
    ...(own ? [`<span>${esc(own)}</span>`] : []),
  ];
  const overview = item === domain.items[0] && !own;
  const crumbs = `<div class="page-crumbs" style="${CRUMBS_STYLE}">${steps.join(SEPARATOR)}</div>`;
  if (titled) return crumbs;
  return crumbs
    + titleBand({ title: own ?? (overview ? domain.label : item.label), label: overview && domain.context.id === PLATFORM ? 'Framework' : '', end: `<!-- end -->${end}<!-- /end -->` });
}

/** The first of a page's breadcrumbs: the site, which goes home. */
function homeCrumb(root, settings) {
  return `<a href="${root}index.html">${esc(settings.name)}</a>${SEPARATOR}`;
}

const SEPARATOR = `<span style="opacity:0.5;margin:0 0.4rem;">/</span>`;

/**
 * The bar across the top.
 *
 * @param {string} root - The site's root, from the page
 * @param {{ name: string, logo?: string, repository?: string|null }} settings
 */
function bar(root, { name, logo, repository }) {
  const mark = logo ? `<img src="${root}${esc(logo)}" alt="" style="height:20px;width:auto;">` : '';
  const home = `<a href="${root}index.html" style="color:${COLORS.white};font-weight:800;text-decoration:none;white-space:nowrap;display:flex;align-items:center;gap:0.5rem;">${mark}${esc(name)}</a>`;
  const source = repository ? `<a href="${esc(repository)}" style="color:${COLORS.lightBlue};text-decoration:none;font-size:var(--text-xs);">GitHub</a>` : '';
  return `<nav class="site-bar" aria-label="${esc(name)}" style="background:${COLORS.darkBlue};border-bottom:3px solid ${COLORS.midBlue};padding:0.5rem 1rem;display:flex;align-items:center;gap:0.75rem;font-size:var(--text);font-family:${FONT};">${home}<span class="${PAGE_CONTROLS}" style="margin-left:auto;display:flex;align-items:center;gap:0.5rem;">${source}</span></nav>`;
}
