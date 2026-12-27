/**
 * A site's own pages, such as a developer portal's getting-started guide.
 *
 * `pages` in the Explorer's settings names a folder, relative to the set's blueprint.yaml, that the
 * build copies into the site. Each Markdown page in it is rendered in the
 * explorer's layout as an HTML page of the same name beside it, titled by its
 * first heading, so a page is written as Markdown rather than built by hand;
 * anything else, an HTML page or an image, is used as it is. A site links its
 * pages from `featured_links` on the home page. Packages' docs are rendered
 * the same way (package-docs.js).
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { Marked } from 'marked';
import { CONTENT_STYLE, twoColumnPage } from './layout.js';
import { COLORS } from './theme.js';

// Markdown read as a whole page, not a field's description, so the full
// CommonMark and GitHub Markdown that marked reads: headings, code blocks,
// tables, quotes. With CONTENT_STYLE for links, code and tables, as the
// explorer's other pages have them. The site's own pages and packages' docs
// (package-docs.js) both use it.
export const PROSE_STYLE = `
  .prose { font-size: var(--text); line-height: 1.65; max-width: 860px; }
  .prose h1 { font-size: 1.5rem; font-weight: 800; color: ${COLORS.heading}; margin: 0 0 1rem; }
  .prose h2 { font-size: 1.15rem; font-weight: 800; color: ${COLORS.heading}; margin: 2rem 0 0.6rem; }
  .prose h3 { font-size: 1rem; font-weight: 700; color: ${COLORS.heading}; margin: 1.5rem 0 0.5rem; }
  .prose h4 { font-size: var(--text); font-weight: 700; color: ${COLORS.heading}; margin: 1.25rem 0 0.4rem; }
  .prose p, .prose ul, .prose ol, .prose table, .prose pre, .prose blockquote { margin: 0 0 1rem; }
  .prose ul, .prose ol { padding-left: 1.5rem; }
  .prose li { margin: 0.2rem 0; }
  .prose pre { background: ${COLORS.sandMid}; border: 1px solid ${COLORS.sandDark}; border-radius: 4px; padding: 0.6rem 0.8rem; overflow-x: auto; font-size: var(--text-xs); }
  .prose pre code { background: none; padding: 0; }
  .prose blockquote { border-left: 3px solid ${COLORS.sandDark}; padding: 0.25rem 1rem; color: ${COLORS.textLight}; }
  .prose table { width: auto; background: ${COLORS.white}; border: 1px solid ${COLORS.sandDark}; }
  .prose img { max-width: 100%; }
  .prose > :first-child { margin-top: 0; }
`;

/** The mark on a page rendered from Markdown: its body's class. */
const RENDERED = 'site-page prose';

/** The site's own pages the menu names, by their names in the pages folder: getting-started, help/access. */
export const menuPageNames = (config) => (config.menu ?? [])
  .flatMap((entry) => (typeof entry === 'string' ? [entry] : entry.label ? entry.items : []));

/**
 * A heading's anchor, as GitHub makes it: its text in lower case, without
 * punctuation, spaces as hyphens, so a link such as guide.md#settings opens
 * the same place on GitHub and here.
 */
export function headingId(text) {
  return text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').toLowerCase().trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
}

/**
 * A Markdown page as HTML, each heading with its anchor, a second heading of
 * the same text numbered as GitHub numbers it (settings-1).
 *
 * @param {string} markdown
 * @returns {string}
 */
export function renderMarkdown(markdown) {
  const seen = new Map();
  const page = new Marked();
  page.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const base = headingId(text);
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        const id = count ? `${base}-${count}` : base;
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
    },
  });
  return page.parse(markdown);
}

/** Every file under a folder. */
export const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? filesUnder(path) : [path];
});

/** A page's title: its first heading, else its file name. */
export function titleOf(markdown, file) {
  const heading = /^#\s+(.+)$/m.exec(markdown);
  if (heading) return heading[1].trim();
  return file.split(sep).pop().replace(/\.md$/, '').replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

/**
 * Render the Markdown pages in the folder the settings name. Nothing to do
 * when it names none.
 *
 * @param {string} contentDir - The built site, where the folder is
 * @param {object} config - The site's settings
 * @throws {Error} When the settings name a folder that isn't there
 */
export function buildSitePages(contentDir, config) {
  const { pages, name: projectName } = config;
  if (!pages) {
    const named = menuPageNames(config);
    if (named.length) throw new Error(`The Explorer's menu names page ${named.join(', ')}, but its settings name no pages folder (pages).`);
    return;
  }
  const folder = join(contentDir, pages);
  if (!existsSync(folder)) {
    throw new Error(`The Explorer's settings name pages: ${pages}, but ${folder} doesn't exist.`);
  }
  // Each page the menu names is one of the folder's, and only one.
  const named = menuPageNames(config);
  const own = filesUnder(folder).filter((path) => /\.(md|html)$/.test(path))
    .map((path) => relative(folder, path).split(sep).join('/').replace(/\.(md|html)$/, ''));
  // An .html page beside an .md is the .md's, rendered when the site was
  // first built, as a portal builds it again, unless it's a page of its own.
  const rendered = (name) => existsSync(join(folder, `${name}.md`)) && existsSync(join(folder, `${name}.html`))
    && readFileSync(join(folder, `${name}.html`), 'utf8').includes(RENDERED);
  for (const name of named) {
    const found = ['.md', '.html'].filter((extension) => existsSync(join(folder, `${name}${extension}`)) && !(extension === '.html' && rendered(name)));
    if (!found.length) throw new Error(`The Explorer's menu names page ${name}, but ${pages} has no ${name}.md or ${name}.html. Its pages: ${[...new Set(own)].sort().join(', ') || 'none'}.`);
    if (found.length > 1) throw new Error(`The Explorer's menu names page ${name}, and ${pages} has both ${name}.md and ${name}.html.`);
  }
  for (const file of filesUnder(folder).filter((path) => path.endsWith('.md'))) {
    const markdown = readFileSync(file, 'utf8');
    const title = titleOf(markdown, file);
    const body = renderMarkdown(markdown);
    writeFileSync(file.replace(/\.md$/, '.html'), twoColumnPage({
      title: `${projectName} — ${title}`,
      breadcrumbs: [{ label: title }],
      headerHtml: '',
      // Its own menu: its sections, by their headings.
      navHtml: [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)]
        .map(([, id, text]) => `<a class="nav-link" href="#${id}">${text}</a>`).join(''),
      mainHtml: `<div class="${RENDERED}">${body}</div>`,
      extraStyle: `${CONTENT_STYLE}${PROSE_STYLE}`,
    }));
  }
}
