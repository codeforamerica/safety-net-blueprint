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
 * another's. A link to a file that isn't a doc, such as a contract, opens it
 * in its repository, and one to nothing it can find is left as text.
 */

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import yaml from 'js-yaml';
import { CONTENT_STYLE, twoColumnPage } from './lib/layout.js';
import { esc, groupedMenu, titleBand, titleCase } from './lib/html.js';
import { sourceLink } from './lib/paths.js';
import { PROSE_STYLE, filesUnder, renderMarkdown, titleOf } from './lib/site-pages.js';
import { COLORS } from './lib/theme.js';
import { generated, hidePaths, menuName } from './lib/config.js';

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
    for (const file of pkg.pages) {
      const page = pageOf(pkg, file);
      const { meta, title } = read.get(page);
      const folder = file.includes('/') ? file.split('/')[0] : null;
      // A domain's own doc, named for it at the top of its package's docs.
      const name = file.replace(/\.md$/, '');
      const domain = !folder && domains.find((d) => name === d || name === `${d}-architecture`);
      if (domain) {
        section('domains', 'Domains', [0, 0]).pages.push({ page, label: titleCase(domain), domain });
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
      (owner.children ??= []).push(item);
      return false;
    });
  }
  for (const found of shown) for (const item of found.pages) item.children?.sort((a, b) => a.number - b.number);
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
  const decisionsHidden = (domain) => docHidden(domain) || domainHides.some((path) => matches(path, domain)
    && path.length === 3 && path[1] === 'docs' && path[2] === 'decisions');
  const domainDocs = all.flatMap((found) => found.pages).filter((item) => item.domain && !docHidden(item.domain))
    .map((item) => (decisionsHidden(item.domain) ? { ...item, children: undefined } : item));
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

  // Every doc, by where it is in the build and in its repository, so a link
  // written either way finds its page.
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
  const { domainDocs, sections } = shownOf(all, config);
  const shown = new Set([...domainDocs, ...sections.flatMap((found) => [found.page, ...found.pages])].filter(Boolean)
    .flatMap((item) => (typeof item === 'string' ? [item] : [item.page, ...(item.children ?? []).map((child) => child.page)])).filter(Boolean));
  // A link to a doc that isn't shown goes to it in its repository.
  for (const [path, at] of byPath) if (!shown.has(at)) byPath.delete(path);
  const sectionOf = new Map(sections.flatMap((found) => [found.page, ...found.pages.map((item) => item.page)].filter(Boolean).map((page) => [page, found])));
  // A doc under another, such as a decision, is labeled with the doc it's under.
  const ownerOf = new Map([...domainDocs, ...sections.flatMap((found) => found.pages)].flatMap((item) => (item.children ?? []).map((child) => [child.page, item])));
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
  // A section's items, numbered docs under a fold for their group, the one the
  // page is in open.
  const itemsOf = (pages, current, root) => {
    // A doc with its decisions under it, in a group that folds, open when the page is one of them.
    const item = (doc) => (doc.children
      ? { label: doc.label, href: `${root}${doc.page}`, current: doc.page === current,
        items: [{ label: 'Decisions', open: doc.children.some((child) => child.page === current), items: doc.children.map(item) }] }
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
  const decisionsMenu = (doc, current, root) => (doc.children?.length ? groupedMenu([{
    label: 'Decisions',
    open: doc.children.some((child) => child.page === current),
    items: doc.children.map((child) => ({ label: child.label, href: `${root}${child.page}`, current: child.page === current })),
  }]) : '');
  const page = ({ title, current, root, headerHtml, mainHtml }) => twoColumnPage({
    title: `${config.name} — ${title}`,
    breadcrumbs: [],
    headerHtml,
    navHtml: domainOf.has(current) ? decisionsMenu(domainOf.get(current), current, root) : menu(current, root),
    mainHtml,
    navWidth: 260,
    navSearch: true,
    extraStyle: `${CONTENT_STYLE}${PROSE_STYLE}`,
  });
  // A doc's text, without its first heading, which the band above shows, and
  // with each link written from the page it's shown on, which for a section's
  // page shown on the Docs home isn't its own.
  const bodyOf = (doc, shownOn) => {
    const { pkg, file, markdown } = read.get(doc);
    return renderMarkdown(markdown.replace(/^\s*#\s+.+\r?\n/, ''))
      .replace(/<a href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (whole, href, rest, text) => {
        const link = linkFor(href, { pkg, file, page: shownOn, byPath });
        return link === null ? text : `<a href="${link}"${rest}>${text}</a>`;
      });
  };
  // A section's docs, as its page lists them: each with its description, as
  // the APIs page lists its APIs.
  const listOf = (found, from) => `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;margin:0 0 1.5rem;"><table style="margin:0;border:0;width:100%;">
      <thead><tr><th>Doc</th><th>What it's about</th></tr></thead>
      <tbody>${found.pages.map((item) => `<tr class="content-item"><td style="white-space:nowrap;"><a href="${esc(posix.relative(posix.dirname(from), item.page))}">${esc(item.label)}</a></td><td>${esc(read.get(item.page).meta.description ?? '')}</td></tr>`).join('')}</tbody></table></div>`;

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
      const body = bodyOf(at, at);
      writeFileSync(join(outDir, at), page({
        title,
        current: at,
        root,
        // A doc is under Docs in the site's menu (site-menu.js), the Docs at its end or a domain's, so each has its title.
        // A label only where it says more than the breadcrumbs' Docs: the section a doc is in, or whose decision it is.
        headerHtml: titleBand({ title, label: isSection || isDomain ? '' : found?.label ?? (ownerOf.has(at) ? `${ownerOf.get(at).label} decision` : ''), about: esc(read.get(at).meta.description ?? '') }),
        mainHtml: `<div class="prose">${body}${isSection ? listOf(found, at) : ''}</div>`,
      }));
    }
  }

  // Each domain's docs, for its Docs in the site's menu (lib/site-menu.js, docOf).
  writeFileSync(join(outDir, DOMAIN_DOCS), JSON.stringify(Object.fromEntries(domainDocs.map((item) => [item.domain,
    { page: item.page, pages: [item.page, ...(item.children ?? []).map((child) => child.page)] }]))));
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
 * Where a link in a doc goes in the site: another doc's page, relative to
 * this one; a file of the docs that isn't a page, such as an image, beside
 * it; a file that isn't a doc, or a doc the site doesn't show, in its
 * repository; an address or an anchor, as written. Null for a relative link
 * to nothing it can find.
 */
function linkFor(href, { pkg, file, page, byPath }) {
  if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) return href;
  const [path, anchor] = href.split('#');
  const hash = anchor === undefined ? '' : `#${anchor}`;
  const fromBuild = join(pkg.dir, dirname(file), decodeURI(path));
  const fromRepo = pkg.repository && `repo:${pkg.repository.url}:${posix.normalize(posix.join(pkg.repository.dir, posix.dirname(file), decodeURI(path)))}`;
  const target = byPath.get(fromBuild) ?? (fromRepo && byPath.get(fromRepo));
  if (target) return `${posix.relative(posix.dirname(page), target) || posix.basename(target)}${hash}`;
  const within = relative(pkg.dir, fromBuild);
  // A link inside the docs can be checked: to nothing there, it's left as text.
  if (!within.startsWith('..') && !existsSync(fromBuild)) return null;
  // A file of the docs, such as an image, is beside it; a doc the site doesn't show is in its repository.
  if (!within.startsWith('..') && !path.endsWith('.md')) return `${posix.relative(posix.dirname(page), posix.join(pkg.slug, within.split('\\').join('/')))}${hash}`;
  if (pkg.repository) {
    const source = sourceLink({ repository: { url: pkg.repository.url, path: posix.normalize(posix.join(pkg.repository.dir, posix.dirname(file), decodeURI(path))) } });
    if (source) return `${source}${hash}`;
  }
  return null;
}
