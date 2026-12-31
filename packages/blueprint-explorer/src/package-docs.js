/**
 * The Docs section: every package's docs, as the build carries them, each
 * package's docs/ folder beside its blueprint.yaml (blueprint-core's
 * build/package-docs.js). Each Markdown page is rendered in the explorer's
 * styles (lib/site-pages.js, PROSE_STYLE), under docs/PACKAGE/; anything else,
 * such as an image, is copied as it is.
 *
 * The menu is by section, each folding, as a docs site's is (Kubernetes's Concepts, Tasks,
 * Tutorials and Reference): a folder of docs is a section, and the same
 * folder in several packages is one, so every package's patterns are
 * together. A folder's README.md is its section's page, and its front matter
 * names the section (`title`) and places it (`weight`, lowest first), as a
 * Hugo section's _index.md does, and its page lists its docs, each with the
 * `description` in its own front matter, which the doc shows under its
 * title too; a section with none is named for its folder
 * and comes after, by name. Each domain's own doc, named for it at its
 * package's top (intake-architecture.md, transcription.md), is under Domains,
 * after the framework's sections, and is the domain's Docs item in the
 * site's menu (lib/site-menu.js). Any other
 * doc at a package's top is under its package.
 *
 * A link from one doc to another, written as the relative path between the
 * two files in their repository, opens its page here, in its own package or
 * another's. A link to an API contract opens its page in the API reference,
 * the page of the resource its anchor names when it has several
 * (transcription-transcripts-openapi.yaml#transcription-profiles). A link to
 * any other file opens it in its repository, and one to nothing it can find
 * is left as text.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import yaml from 'js-yaml';
import { CONTENT_STYLE, twoColumnPage } from './lib/layout.js';
import { PACKAGE_DETAILS_STYLE, packageDetails } from './context-map/context-about.js';
import { esc, groupedMenu, pageTitle, titleBand, titleCase } from './lib/html.js';
import { sourceLink } from './lib/paths.js';
import { PROSE_STYLE, drawDiagrams, filesUnder, renderMarkdown, titleOf } from './lib/site-pages.js';
import { COLORS } from './lib/theme.js';
import { folderOf, generated, hiddenResources, hiddenSections, hidePaths, isHiddenResource, menuName } from './lib/config.js';
import { documented, resourcesOf } from './lib/api-pages.js';

/** The folder a package keeps its docs in, beside its blueprint.yaml. */
const DOCS_FOLDER = 'docs';

/** The section's folder in the site. */
const SECTION = 'docs';

/** A section's page, in its folder. */
const SECTION_PAGE = 'README.md';

/**
 * Each package with docs in the build: its name, its folder in the site,
 * where its docs are in the build and in its repository, and its pages.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 */
export function packagesWithDocs(docs) {
  return docs
    .filter((doc) => doc.type === 'package' && doc.path)
    .map((doc) => {
      const dir = join(dirname(doc.path), DOCS_FOLDER);
      if (!existsSync(dir)) return null;
      const name = doc.package ?? 'docs';
      const files = filesUnder(dir).map((file) => relative(dir, file).split('\\').join('/')).sort();
      return {
        name,
        slug: name.split('/').pop(),
        dir,
        repository: doc.repository ? { url: doc.repository.url, dir: posix.join(posix.dirname(doc.repository.path), DOCS_FOLDER) } : null,
        files,
        pages: files.filter((file) => file.endsWith('.md')),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** A Markdown file's front matter, if it has any, and the rest. */
export function frontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { meta: {}, markdown: text };
  return { meta: yaml.load(match[1]) ?? {}, markdown: text.slice(match[0].length) };
}

/**
 * A domain's own doc, `<domain>.md` or `<domain>-architecture.md` in the docs
 * of a package in the build: its front matter and its Markdown, and the
 * package and file it's in, or null without one.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {string} domain - The domain's name, such as `transcription`
 * @returns {{ meta: object, markdown: string }|null}
 */
export function domainDoc(docs, domain) {
  const names = [`${domain}.md`, `${domain}-architecture.md`];
  for (const pkg of packagesWithDocs(docs)) {
    const file = names.find((name) => pkg.files.includes(name));
    if (file) return { ...frontMatter(readFileSync(join(pkg.dir, file), 'utf8')), pkg, file };
  }
  return null;
}

/**
 * A domain doc's sections: what's before its first `## ` heading, then each
 * section with its title and its Markdown.
 *
 * @param {string} markdown
 * @returns {{ intro: string, sections: { title: string, markdown: string }[] }}
 */
export function docSections(markdown) {
  const [intro, ...parts] = markdown.split(/^## /m);
  return {
    intro,
    sections: parts.map((part) => {
      const [title, ...rest] = part.split('\n');
      return { title: title.trim(), markdown: rest.join('\n') };
    }),
  };
}

/**
 * Whether the domain's overview page shows this section of its doc
 * (context-map/context-page.js): its Overview, "What happens during …" in an
 * older doc, and its Limits.
 * Its Docs page leaves them out, so the two don't repeat each other.
 */
export const onOverview = (title) => title === 'Overview' || title.startsWith('What happens') || title === 'Limits';

/**
 * The folders of a domain's docs, beside its own doc, by who reads them, as
 * GitLab's docs are divided (Use, Administer, Extend), then its decisions.
 * Each is a fold under the domain's Docs, in this order, and a site can hide
 * each (DOMAIN/docs/FOLDER).
 */
export const DOMAIN_FOLDERS = [
  { folder: 'use', label: 'Use' },
  { folder: 'administer', label: 'Administer' },
  { folder: 'extend', label: 'Extend' },
  { folder: 'decisions', label: 'Decisions' },
];
const foldOrder = (folder) => DOMAIN_FOLDERS.findIndex((each) => each.folder === folder);

/** Where in a domain's package the Explorer writes the page of its package's details. */
const DETAILS_PAGE = 'administer/package-details.html';

/** A page's place in the site, from the section's folder. */
const pageOf = (pkg, file) => `${pkg.slug}/${file.replace(/\.md$/, '.html')}`;

/**
 * The menu's sections, each with its page, if it has one, and its docs: the
 * folders by weight, then the domains' docs, then each package's other
 * docs.
 *
 * @param {ReturnType<typeof packagesWithDocs>} packages
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @param {Map<string, { meta: object, title: string }>} read - Each page's front matter and title
 * @returns {Array<{ label: string, page: string|null, pages: Array<{ page: string, label: string, domain?: string }> }>}
 */
function sectionsOf(packages, docs, read) {
  const sections = new Map();
  const section = (key, label, order) => {
    if (!sections.has(key)) sections.set(key, { label, order, page: null, pages: [] });
    return sections.get(key);
  };
  for (const pkg of packages) {
    const domains = [...new Set(docs.filter((doc) => doc.package === pkg.name && doc.domain).map((doc) => doc.domain))];
    // A domain's own doc, named for it at the top of its package's docs.
    const domainOf = (file) => !file.includes('/') && domains.find((d) => file === `${d}.md` || file === `${d}-architecture.md`);
    const own = pkg.pages.filter(domainOf).map((file) => ({ page: pageOf(pkg, file), label: titleCase(domainOf(file)), domain: domainOf(file) }));
    for (const item of own) section('domains', 'Domains', [0, 0]).pages.push(item);
    for (const file of pkg.pages) {
      const page = pageOf(pkg, file);
      const { meta, title } = read.get(page);
      const folder = file.includes('/') ? file.split('/')[0] : null;
      if (domainOf(file)) continue;
      // A domain's use, administer and extend docs are under its own doc, in
      // a package with one domain's doc.
      if (own.length === 1 && folder !== 'decisions' && foldOrder(folder) !== -1) {
        (own[0].children ??= []).push({ page, label: title, weight: meta.weight, folder });
        continue;
      }
      if (folder) {
        const found = section(`folder:${folder}`, folder.charAt(0).toUpperCase() + folder.slice(1), [1, Infinity]);
        if (file === `${folder}/${SECTION_PAGE}`) {
          if (!found.page) {
            found.page = page;
            if (meta.title) found.label = String(meta.title);
            if (Number.isFinite(meta.weight)) found.order = [1, meta.weight];
          }
        } else {
          // A numbered doc, such as a decision named intake-0003-…, is grouped
          // under the name before its number, in number order.
          const numbered = /^(.+)-(\d{4})-/.exec(file.split('/').pop());
          found.pages.push({ page, label: title, weight: meta.weight, ...(numbered && { group: numbered[1], number: Number(numbered[2]) }) });
        }
        continue;
      }
      section(`package:${pkg.slug}`, titleCase(pkg.slug), [2, 0]).pages.push({ page, label: title, weight: meta.weight });
    }
  }
  const byOrder = (a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.label.localeCompare(b.label);
  const shown = [...sections.values()].filter((found) => found.page || found.pages.length);
  // The framework's sections first, then the domains: a reader learns what the
  // blueprint is and how to work with it before how a system's domains are
  // made. Then each package's other docs.
  const domains = shown.filter((found) => found.order[0] === 0);
  const folders = shown.filter((found) => found.order[0] === 1).sort(byOrder);
  const others = shown.filter((found) => found.order[0] === 2).sort(byOrder);
  // A numbered doc, such as a decision named intake-0003-…, sits under the doc
  // it comes from, in its own package: the domain's doc, or the doc with the
  // name before its number (rules-contracts.md for rules-contracts-0001-…).
  const packageOf = (item) => item.page.split('/')[0];
  const owners = new Map();
  for (const found of shown) {
    for (const item of found.pages) {
      if (item.group) continue;
      const stem = item.page.split('/').pop().replace(/\.html$/, '');
      for (const name of [item.domain, stem.replace(/-architecture$/, ''), stem].filter(Boolean)) owners.set(`${packageOf(item)}:${name}`, item);
    }
  }
  for (const found of shown) {
    found.pages = found.pages.filter((item) => {
      const owner = item.group && owners.get(`${packageOf(item)}:${item.group}`);
      if (!owner) return true;
      (owner.children ??= []).push({ ...item, folder: 'decisions' });
      return false;
    });
  }
  // A domain's folders in their order; in one, by weight, then number, then title.
  const byWeight = (item) => (Number.isFinite(item.weight) ? item.weight : Infinity);
  for (const found of shown) for (const item of found.pages) item.children?.sort((a, b) => foldOrder(a.folder) - foldOrder(b.folder)
    || byWeight(a) - byWeight(b) || (a.number ?? 0) - (b.number ?? 0) || a.label.localeCompare(b.label));
  return [...folders, ...domains, ...others]
    .filter((found) => found.page || found.pages.length)
    // A doc's own weight places it first, as a section's places the section;
    // numbered docs go by their group and number; the rest by title.
    .map((found) => ({ ...found, pages: found.pages.sort((a, b) => (Number.isFinite(a.weight) ? a.weight : Infinity) - (Number.isFinite(b.weight) ? b.weight : Infinity)
      || (a.group ?? '').localeCompare(b.group ?? '') || (a.number ?? 0) - (b.number ?? 0) || a.label.localeCompare(b.label)) }));
}

/** Where each domain's docs are listed in the site, beside its docs. */
export const DOMAIN_DOCS = 'domains.json';

/** Where the sections of the Docs at the menu's end are listed, beside its docs. */
export const DOCS_SECTIONS = 'sections.json';

/**
 * What the site shows of the docs, by its menu: each domain's doc and its
 * decisions, under the domain's Docs, but what its hide paths leave out
 * (DOMAIN, DOMAIN/docs, DOMAIN/docs/decisions, * for every domain); and the
 * rest, the blueprint's own docs, by section, when the menu has the Explorer
 * build them (autogenerate: docs), but the sections and docs its hide paths
 * leave out (conventions, guides/explorer-settings). A site with no menu
 * shows them all.
 *
 * @throws {Error} When a docs hide path names no section or doc
 */
function shownOf(all, config) {
  const matches = (path, domain) => path[0] === '*' || path[0] === domain;
  const domainHides = hidePaths(config, 'domains');
  const docHidden = (domain) => domainHides.some((path) => matches(path, domain)
    && ((path.length === 1 && path[0] !== '*') || (path.length === 2 && path[1] === 'docs')));
  const folderHidden = (domain, folder) => domainHides.some((path) => matches(path, domain)
    && path.length === 3 && path[1] === 'docs' && path[2] === folder);
  const overviewHidden = (domain) => domainHides.some((path) => matches(path, domain) && path.length === 2 && path[1] === 'overview');
  const domainDocs = all.flatMap((found) => found.pages).filter((item) => item.domain && !docHidden(item.domain))
    .map((item) => {
      const children = item.children?.filter((child) => !folderHidden(item.domain, child.folder));
      return { ...item, children: children?.length ? children : undefined };
    })
    .map((item) => ({ ...item, overviewShown: !overviewHidden(item.domain) }));
  if (config.menu && !generated(config, 'docs')) return { domainDocs, sections: [] };
  let sections = all.map((found) => ({ ...found, pages: found.pages.filter((item) => !item.domain) }))
    .filter((found) => found.page || found.pages.length);
  for (const path of hidePaths(config, 'docs')) {
    const said = `The Explorer's menu hides ${path.join('/')} (autogenerate: docs)`;
    const found = sections.find((each) => menuName(each.label) === path[0]);
    if (!found) throw new Error(`${said}, but Docs has no section ${path[0]}. Its sections: ${sections.map((each) => menuName(each.label)).join(', ')}.`);
    if (path.length === 1) { sections = sections.filter((each) => each !== found); continue; }
    const kept = found.pages.filter((item) => menuName(item.label) !== path[1]);
    if (kept.length === found.pages.length || path.length > 2) {
      throw new Error(`${said}, but ${path[0]} has no doc ${path.slice(1).join('/')}. Its docs: ${found.pages.map((item) => menuName(item.label)).join(', ')}.`);
    }
    found.pages = kept;
  }
  return { domainDocs, sections: sections.filter((found) => found.page || found.pages.length) };
}

/**
 * Every doc the site shows, with what the section needs to write them: each
 * doc's page by where it is in the build and in its repository, so a link
 * written either way finds it; each page's doc, read; and the domains' docs
 * and the sections, as the menu shows them, and every page shown.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @param {ReturnType<typeof packagesWithDocs>} [packages]
 */
function docsIndex(docs, config, packages = packagesWithDocs(docs)) {
  const byPath = new Map();
  const read = new Map();
  for (const pkg of packages) {
    for (const file of pkg.pages) {
      const page = pageOf(pkg, file);
      byPath.set(join(pkg.dir, file), page);
      if (pkg.repository) byPath.set(`repo:${pkg.repository.url}:${posix.join(pkg.repository.dir, file)}`, page);
      const { meta, markdown } = frontMatter(readFileSync(join(pkg.dir, file), 'utf8'));
      read.set(page, { pkg, file, meta, markdown, title: meta.title ? String(meta.title) : titleOf(markdown, file) });
    }
  }
  const all = sectionsOf(packages, docs, read);
  // A domain in a package has a page of the package's details, the last of its
  // Administer docs: what a project sets to use it, what it adds and its files.
  // A package with several domains has one, which each of them links to.
  const detailsPages = new Set();
  for (const item of all.flatMap((found) => found.pages).filter((each) => each.domain)) {
    if (!packageDetails({ docs, config, domain: item.domain })) continue;
    const slug = item.page.split('/')[0];
    const page = `${slug}/${DETAILS_PAGE}`;
    if (read.has(page) && !detailsPages.has(page)) throw new Error(`${page} is the page the Explorer writes for ${item.label}'s package details; rename the doc.`);
    detailsPages.add(page);
    read.set(page, { pkg: packages.find((pkg) => pkg.slug === slug), file: DETAILS_PAGE, title: 'Package details', markdown: '',
      meta: { description: 'What a project sets to use this package, what the package adds, and its files.' } });
    (item.children ??= []).push({ page, label: 'Package details', folder: 'administer', details: true });
    item.children.sort((a, b) => foldOrder(a.folder) - foldOrder(b.folder));
  }
  const { domainDocs, sections } = shownOf(all, config);
  const shown = new Set([...domainDocs, ...sections.flatMap((found) => [found.page, ...found.pages])].filter(Boolean)
    .flatMap((item) => (typeof item === 'string' ? [item] : [item.page, ...(item.children ?? []).map((child) => child.page)])).filter(Boolean));
  // A link to a doc that isn't shown goes to it in its repository.
  for (const [path, at] of byPath) if (!shown.has(at)) byPath.delete(path);
  return { byPath, read, domainDocs, sections, shown };
}

/**
 * Each API contract's pages in the API reference, by where the contract is
 * in the build and in its repository: its resources' pages, by the
 * resource's name as an anchor names it (transcription-profiles), but those
 * the menu hides. None when the site has no API reference.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @returns {Map<string, Map<string, string>>} Each page from the site's root
 */
function contractPages(docs, config) {
  const contracts = new Map();
  if (hiddenSections(config).includes('api-reference')) return contracts;
  const hidden = hiddenResources(config);
  for (const doc of documented(docs)) {
    const pages = new Map(resourcesOf([doc]).filter(({ domain, name }) => !isHiddenResource(hidden, domain, name))
      .map(({ name, page }) => [name, `${folderOf('api-reference')}/${page}.html`]));
    if (!pages.size) continue;
    if (doc.path) contracts.set(doc.path, pages);
    if (doc.repository?.url && doc.repository.path) contracts.set(`repo:${doc.repository.url}:${posix.normalize(doc.repository.path)}`, pages);
  }
  return contracts;
}

/**
 * Where each link in the docs goes, from any page of the site: the same as
 * on a Docs page (linkFor), for a page outside the section that shows a
 * doc's text, such as a domain's overview.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @returns {(href: string, from: { pkg: object, file: string, page: string }) => string|null}
 *   `page` is the page it's shown on, from the site's root
 */
export function docLinks(docs, config) {
  const { byPath } = docsIndex(docs, config);
  const contracts = contractPages(docs, config);
  return (href, { pkg, file, page }) => linkFor(href, { pkg, file, page, byPath, contracts });
}

/**
 * Write the section.
 *
 * @param {object} options
 * @param {string} options.contentDir - The built site
 * @param {import('@codeforamerica/blueprint-core').Doc[]} options.docs - The build
 * @param {{ name: string }} options.config - The site's settings
 */
export function build({ contentDir, docs, config }) {
  const outDir = join(contentDir, SECTION);
  rmSync(outDir, { recursive: true, force: true });
  const packages = packagesWithDocs(docs);
  if (!packages.some((pkg) => pkg.pages.length)) return;
  const { byPath, read, domainDocs, sections, shown } = docsIndex(docs, config, packages);
  const contracts = contractPages(docs, config);
  const sectionOf = new Map(sections.flatMap((found) => [found.page, ...found.pages.map((item) => item.page)].filter(Boolean).map((page) => [page, found])));
  // A doc under another, such as a decision, is labeled with the doc it's under.
  const ownerOf = new Map([...domainDocs, ...sections.flatMap((found) => found.pages)].flatMap((item) => (item.children ?? []).map((child) => [child.page, item])));
  // What a doc under another is labeled: the doc's name, then its fold's, such as "Transcription decision".
  const childLabel = (page) => {
    const owner = ownerOf.get(page);
    const folder = owner.children.find((child) => child.page === page).folder;
    // A use doc is with the domain's guides in the site's menu, so it's one of them.
    if (folder === 'decisions') return `${owner.label} decision`;
    if (folder === 'use') return `${owner.label} guide`;
    return `${owner.label} · ${DOMAIN_FOLDERS.find((each) => each.folder === folder).label}`;
  };
  // A domain's doc and its decisions are under the domain's Docs in the site's
  // menu, so their page's own menu is the doc's decisions.
  const domainOf = new Map(domainDocs.flatMap((item) => [item.page, ...(item.children ?? []).map((child) => child.page)].map((page) => [page, item])));

  // Each section folds, the one the page is in open, as a docs site's sidebar is.
  // A group of numbered docs is named for what it's about: a domain by its
  // name, as Domains names it, and a topic by the title of the doc it's from
  // (rules-contracts.md for rules-contracts-0001-…).
  const domains = new Set(docs.filter((doc) => doc.domain).map((doc) => doc.domain));
  const titleOfDoc = new Map([...read.values()].map(({ file, title }) => [file.split('/').pop().replace(/\.md$/, ''), title]));
  const groupLabel = (group) => (domains.has(group) ? titleCase(group) : titleOfDoc.get(group) ?? titleOfDoc.get(`${group}-architecture`) ?? titleCase(group));
  // A doc's children, a fold for each of its folders (DOMAIN_FOLDERS), the one the page is in open.
  const folds = (doc, current, root) => DOMAIN_FOLDERS
    .filter(({ folder }) => !domainDocs.includes(doc) || folder !== 'use')
    .map(({ folder, label }) => ({ folder, label, children: doc.children.filter((child) => child.folder === folder) }))
    .filter(({ children }) => children.length)
    .map(({ folder, label, children }) => ({
      label,
      // Open, but for the decisions, a long list few readers want, unless the page is one of them.
      open: folder !== 'decisions' || children.some((child) => child.page === current),
      items: children.map((child) => ({ label: child.label, href: `${root}${child.page}`, current: child.page === current })),
    }));
  // A section's items, numbered docs under a fold for their group, the one the
  // page is in open.
  const itemsOf = (pages, current, root) => {
    // A doc with its decisions under it, in a group that folds, open when the page is one of them.
    const item = (doc) => (doc.children
      ? { label: doc.label, href: `${root}${doc.page}`, current: doc.page === current, items: folds(doc, current, root) }
      : { label: doc.label, href: `${root}${doc.page}`, current: doc.page === current });
    const groups = new Map();
    const items = [];
    for (const doc of pages) {
      if (!doc.group) { items.push(item(doc)); continue; }
      if (!groups.has(doc.group)) {
        groups.set(doc.group, { label: groupLabel(doc.group), open: false, items: [] });
        items.push(groups.get(doc.group));
      }
      const group = groups.get(doc.group);
      group.items.push(item(doc));
      if (doc.page === current) group.open = true;
    }
    return items;
  };
  // A doc's own menu is its section's docs; the sections are the site's menu's (site-menu.js).
  const menu = (current, root) => groupedMenu(sections.filter((found) => found === (sectionOf.get(current) ?? sectionOf.get(ownerOf.get(current)?.page))).map((found) => ({
    label: found.label,
    href: `${root}${found.page ?? found.pages[0].page}`,
    // A section's own page, its README, first under its name.
    page: 'Overview',
    current: Boolean(found.page) && found.page === current,
    open: found.page === current || found.pages.some((item) => item.page === current || item.children?.some((child) => child.page === current)),
    items: itemsOf(found.pages, current, root),
  })));
  const decisionsMenu = (doc, current, root) => (doc.children?.length ? groupedMenu(folds(doc, current, root)) : '');
  const page = ({ title, current, root, headerHtml, mainHtml }) => twoColumnPage({
    title: pageTitle(config, title),
    breadcrumbs: [],
    headerHtml,
    navHtml: domainOf.has(current) ? decisionsMenu(domainOf.get(current), current, root) : menu(current, root),
    mainHtml,
    navWidth: 260,
    navSearch: true,
    extraStyle: `${CONTENT_STYLE}${PROSE_STYLE}${PACKAGE_DETAILS_STYLE}`,
  });
  // A doc's text, without its first heading, which the band above shows, and
  // with each link written from the page it's shown on, which for a section's
  // page shown on the Docs home isn't its own.
  const bodyOf = (doc, shownOn) => {
    const { pkg, file, markdown: whole } = read.get(doc);
    // A domain's doc leaves out what its overview shows.
    const domainItem = domainDocs.find((item) => item.page === doc);
    const { intro, sections: parts } = docSections(whole);
    const markdown = domainItem?.overviewShown
      ? [intro, ...parts.filter((part) => !onOverview(part.title)).map((part) => `## ${part.title}\n${part.markdown}`)].join('')
      : whole;
    return relinked(renderMarkdown(markdown.replace(/^\s*#\s+.+\r?\n/, '')),
      (href) => linkFor(href, { pkg, file, page: posix.join(SECTION, shownOn), byPath, contracts }));
  };
  // A section's docs, as its page lists them: each with its description, as
  // the APIs page lists its APIs.
  const listOf = (found, from) => `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;margin:0 0 1.5rem;"><table style="margin:0;border:0;width:100%;">
      <thead><tr><th>Doc</th><th>What it's about</th></tr></thead>
      <tbody>${found.pages.map((item) => `<tr class="content-item"><td style="white-space:nowrap;"><a href="${esc(posix.relative(posix.dirname(from), item.page))}">${esc(item.label)}</a></td><td>${esc(read.get(item.page).meta.description ?? '')}</td></tr>`).join('')}</tbody></table></div>`;

  // A domain's doc ends with its docs, a heading for each folder but its use
  // docs, which are with its guides, and its decisions, which its menu lists.
  const docsOf = (doc, from) => DOMAIN_FOLDERS.filter(({ folder }) => folder !== 'decisions' && folder !== 'use')
    .map(({ folder, label }) => ({ label, pages: (doc.children ?? []).filter((child) => child.folder === folder) }))
    .filter(({ pages }) => pages.length)
    .map((found) => `<h2>${esc(found.label)}</h2>${listOf(found, from)}`).join('');
  for (const pkg of packages) {
    for (const file of pkg.files) {
      const to = join(outDir, pkg.slug, file);
      mkdirSync(dirname(to), { recursive: true });
      if (!file.endsWith('.md')) {
        copyFileSync(join(pkg.dir, file), to);
        continue;
      }
      const at = pageOf(pkg, file);
      if (!shown.has(at)) continue;
      const root = '../'.repeat(at.split('/').length - 1);
      const { markdown, title } = read.get(at);
      const found = sectionOf.get(at);
      const isSection = found?.page === at;
      const isDomain = domainDocs.some((item) => item.page === at);
      // Its diagrams drawn, or else a link to it in its repository, which draws them.
      const source = pkg.repository ? sourceLink({ repository: { url: pkg.repository.url, path: posix.join(pkg.repository.dir, file) } }) : null;
      const body = drawDiagrams(bodyOf(at, at), source);
      writeFileSync(join(outDir, at), page({
        title,
        current: at,
        root,
        // A doc is under Docs in the site's menu (site-menu.js), the Docs at its end or a domain's, so each has its title.
        // A label only where it says more than the breadcrumbs' Docs: the section a doc is in, or whose decision it is.
        headerHtml: titleBand({ title, label: isSection || isDomain ? '' : found?.label ?? (ownerOf.has(at) ? childLabel(at) : ''), about: esc(read.get(at).meta.description ?? '') }),
        mainHtml: `<div class="prose">${body}${isSection ? listOf(found, at) : ''}${isDomain ? docsOf(domainDocs.find((item) => item.page === at), at) : ''}</div>`,
      }));
    }
  }
  const written = new Set();
  for (const item of domainDocs) {
    for (const child of (item.children ?? []).filter((each) => each.details && !written.has(each.page))) {
      written.add(child.page);
      const root = '../'.repeat(child.page.split('/').length - 1);
      mkdirSync(dirname(join(outDir, child.page)), { recursive: true });
      writeFileSync(join(outDir, child.page), page({
        title: child.label,
        current: child.page,
        root,
        headerHtml: titleBand({ title: child.label, label: childLabel(child.page), about: esc(read.get(child.page).meta.description) }),
        // Its registries' pages are at the site's root, above the docs.
        mainHtml: `<div class="prose">${packageDetails({ docs, config, domain: item.domain, root: `${root}../` })}</div>`,
      }));
    }
  }

  // Each domain's docs, for its Docs in the site's menu (lib/site-menu.js, docOf).
  // Its use docs are with its guides in the site's menu; its Docs are its own doc and the rest (lib/site-menu.js).
  writeFileSync(join(outDir, DOMAIN_DOCS), JSON.stringify(Object.fromEntries(domainDocs.map((item) => {
    const children = item.children ?? [];
    const others = children.filter((child) => child.folder !== 'use');
    return [item.domain, {
      page: item.page,
      pages: [item.page, ...others.map((child) => child.page)],
      use: children.filter((child) => child.folder === 'use').map((child) => ({ label: child.label, page: child.page })),
    }];
  }))));
  if (!sections.length) return;
  writeFileSync(join(outDir, DOCS_SECTIONS), JSON.stringify(sections.map((found) => ({
    label: found.label,
    page: found.page ?? found.pages[0].page,
    pages: [found.page, ...found.pages.flatMap((item) => [item.page, ...(item.children ?? []).map((child) => child.page)])].filter(Boolean),
  }))));
  const index = sections.map((found) => {
    const about = found.page ? bodyOf(found.page, 'index.html') : '';
    const heading = found.page ? `<a href="${esc(found.page)}">${esc(found.label)}</a>` : esc(found.label);
    return `<h2>${heading}</h2>${about}${listOf(found, 'index.html')}`;
  }).join('');
  writeFileSync(join(outDir, 'index.html'), page({
    title: 'Docs',
    current: null,
    root: '',
    headerHtml: titleBand({ title: 'Docs', about: 'The docs on the blueprint itself, by section. Each domain\'s are under its own Docs.' }),
    mainHtml: `<div class="prose">${index}</div>`,
  }));
}

/**
 * A doc's HTML with each link where `linkFor` says it goes, or its text where
 * it goes nowhere.
 *
 * @param {string} html
 * @param {(href: string) => string|null} linkFor
 */
export const relinked = (html, linkFor) => html.replace(/<a href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (whole, href, rest, text) => {
  const link = linkFor(href);
  return link === null ? text : `<a href="${link}"${rest}>${text}</a>`;
});

/**
 * Where a link in a doc goes in the site, from the page it's shown on, both
 * from the site's root: another doc's page; a contract's page in the API
 * reference, the page of the resource its anchor names, or of its only
 * resource; a file of the docs that isn't a page, such as an image, beside
 * it; a file that isn't a doc, or a doc the site doesn't show, in its
 * repository; an address or an anchor, as written. Null for a relative link
 * to nothing it can find.
 */
function linkFor(href, { pkg, file, page, byPath, contracts }) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) return href;
  const [path, anchor] = href.split('#');
  const hash = anchor === undefined ? '' : `#${anchor}`;
  const from = (target) => posix.relative(posix.dirname(page), target) || posix.basename(target);
  const fromBuild = join(pkg.dir, dirname(file), decodeURI(path));
  const fromRepo = pkg.repository && `repo:${pkg.repository.url}:${posix.normalize(posix.join(pkg.repository.dir, posix.dirname(file), decodeURI(path)))}`;
  const target = byPath.get(fromBuild) ?? (fromRepo && byPath.get(fromRepo));
  if (target) return `${from(posix.join(SECTION, target))}${hash}`;
  const resources = contracts.get(fromBuild) ?? (fromRepo && contracts.get(fromRepo));
  const resource = resources && (anchor === undefined ? (resources.size === 1 ? [...resources.values()][0] : null) : resources.get(anchor));
  if (resource) return from(resource);
  const within = relative(pkg.dir, fromBuild);
  // A link inside the docs can be checked: to nothing there, it's left as text.
  if (!within.startsWith('..') && !existsSync(fromBuild)) return null;
  // A file of the docs, such as an image, is beside it; a doc the site doesn't show is in its repository.
  if (!within.startsWith('..') && !path.endsWith('.md')) return `${from(posix.join(SECTION, pkg.slug, within.split('\\').join('/')))}${hash}`;
  if (pkg.repository) {
    const source = sourceLink({ repository: { url: pkg.repository.url, path: posix.normalize(posix.join(pkg.repository.dir, posix.dirname(file), decodeURI(path))) } });
    if (source) return `${source}${hash}`;
  }
  return null;
}
