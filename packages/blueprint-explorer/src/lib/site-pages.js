/**
 * A site's own pages, such as a developer portal's getting-started guide.
 *
 * `pages` in the Explorer's settings names a folder, relative to the set's blueprint.yaml, that the
 * build copies into the site. Each Markdown page in it is rendered in the
 * explorer's layout as an HTML page of the same name beside it, titled by its
 * first heading, so a page is written as Markdown rather than built by hand;
 * anything else, an HTML page or an image, is used as it is. A site links its
 * pages from `home.links`, the home page's buttons. Packages' docs are rendered
 * the same way (package-docs.js).
 */

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';
import { Marked } from 'marked';
import { CONTENT_STYLE, twoColumnPage } from './layout.js';
import { COLORS } from './theme.js';
import { esc } from './html.js';

// Markdown read as a whole page, not a field's description, so the full
// CommonMark and GitHub Markdown that marked reads: headings, code blocks,
// tables, quotes. With CONTENT_STYLE for links, code and tables, as the
// explorer's other pages have them. The site's own pages and packages' docs
// (package-docs.js) both use it.
/**
 * A page's sections, by their headings, beside it on the right, as Docusaurus
 * and Starlight show a page's table of contents: only with two or more, and
 * only where the window is wide enough.
 *
 * @param {string} body - The page's HTML
 * @returns {string} HTML, empty with fewer than two
 */
export function onThisPage(body) {
  const sections = [...body.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  if (sections.length < 2) return '';
  return `<nav class="on-this-page" aria-label="On this page"><p class="on-this-page-h">On this page</p>${sections
    .map(([, id, text]) => `<a href="#${id}">${text}</a>`).join('')}</nav>`;
}

const ON_THIS_PAGE_STYLE = `
  .page-with-sections { display: flex; gap: 2.5rem; align-items: flex-start; }
  .page-with-sections > .prose { flex: 1; min-width: 0; }
  .on-this-page { position: sticky; top: 1rem; flex: none; width: 13rem; font-size: var(--text-sm); line-height: 1.4; }
  .on-this-page-h { margin: 0 0 .5rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: ${COLORS.textLight}; }
  .on-this-page a { display: block; padding: .2rem 0; color: ${COLORS.textLight}; text-decoration: none; }
  .on-this-page a:hover { color: ${COLORS.midBlue}; }
  @media (max-width: 1100px) { .on-this-page { display: none; } }`;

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
  /* Whole words: a column is never narrower than its longest word, so none splits mid-word. */
  .prose td, .prose th { word-break: normal; overflow-wrap: normal; }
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
      // A Mermaid diagram, which GitHub draws too, for drawDiagrams to draw.
      code({ text, lang }) {
        return lang === 'mermaid' ? `<figure class="diagram"><pre class="mermaid">${esc(text)}</pre></figure>\n` : false;
      },
    },
  });
  return page.parse(markdown);
}

/**
 * Mermaid, loaded from jsDelivr at a pinned version, only on a page that has
 * a diagram, as the Whisper adapter loads its library: nothing is bundled
 * with the site. Only this folder of jsDelivr is loaded, so a portal's
 * content security policy allows just it (Mermaid's own chunks are in it).
 */
export const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@13.0.0/dist/mermaid.esm.min.mjs';

/**
 * A page's diagrams drawn as pictures once Mermaid loads; until then and if
 * it can't, their text stays hidden. When it can't load, each says so, with
 * a link to the page's source where its host draws it, such as on GitHub, or
 * shows its text when there's no such link.
 *
 * @param {string} html - The page's body, as renderMarkdown writes it
 * @param {string|null} [source] - Where the page's Markdown is shown, drawn
 * @returns {string} The body, with what draws its diagrams; as it was without any
 */
export function drawDiagrams(html, source = null) {
  if (!html.includes('<figure class="diagram">')) return html;
  const fallback = source
    ? `<figcaption class="diagram-fallback">This diagram couldn't be displayed. <a href="${esc(source)}">View it on GitHub</a>.</figcaption>`
    : '<figcaption class="diagram-fallback">This diagram couldn\'t be displayed. Its source:</figcaption>';
  return `${html.replace(/<figure class="diagram">/g, `<figure class="diagram${source ? ' diagram-linked' : ''}">${fallback}`)}
<style>
  /* Room above the drawing for its Enlarge button, so the button never covers it. */
  figure.diagram { position: relative; margin: 1rem 0 1.5rem; padding-top: 1.9rem; overflow-x: auto; }
  figure.diagram pre.mermaid[data-processed] { cursor: zoom-in; }
  .diagram-enlarge { position: absolute; top: 0; right: 0; font-weight: 600; font-size: var(--text-xs); font-family: inherit; color: ${COLORS.midBlue};
    background: ${COLORS.white}; border: 1px solid ${COLORS.sandDark}; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
  dialog.diagram-large { box-sizing: border-box; margin: auto; width: 95vw; height: 90vh; max-width: none; max-height: none; padding: 2.5rem 1.5rem 1.5rem; border: 0; border-radius: 8px; }
  dialog.diagram-large::backdrop { background: rgba(0,0,0,.5); }
  dialog.diagram-large { overflow: auto; }
  dialog.diagram-large svg { display: block; width: 100%; height: 100%; max-width: none !important; }
  dialog.diagram-large .diagram-tools { position: sticky; top: -1.9rem; float: right; display: flex; gap: .4rem; margin: -1.9rem 0 0; z-index: 1; }
  dialog.diagram-large .diagram-tools .diagram-enlarge { position: static; }
  figure.diagram pre.mermaid { background: none; border: 0; padding: 0; }
  figure.diagram pre.mermaid:not([data-processed]) { visibility: hidden; height: 0; }
  figure.diagram .diagram-fallback { display: none; font-size: var(--text-sm); color: ${COLORS.textLight}; }
  figure.diagram.diagram-failed .diagram-fallback { display: block; }
  figure.diagram.diagram-failed:not(.diagram-linked) pre.mermaid { visibility: visible; height: auto; }
</style>
<script type="module">
const figures = [...document.querySelectorAll('figure.diagram')];
try {
  const { default: mermaid } = await import('${MERMAID}');
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
  await mermaid.run({ nodes: figures.map((figure) => figure.querySelector('pre.mermaid')) });
  // Each drawn diagram opens filling the window, as GitHub's do: from its
  // Enlarge button or a click on it. Escape, Close or a click outside closes it.
  const large = document.createElement('dialog');
  large.className = 'diagram-large';
  large.setAttribute('aria-label', 'Diagram');
  const button = (label, name, act) => Object.assign(document.createElement('button'), {
    type: 'button', className: 'diagram-enlarge', textContent: label, title: name, onclick: act,
  });
  // Fit fills the window; each step in or out is a quarter more or less, and
  // a zoomed diagram scrolls in the window.
  let zoom = 1;
  const zoomTo = (to) => {
    zoom = Math.min(8, Math.max(0.25, to));
    const svg = large.querySelector('svg');
    if (!svg) return;
    svg.style.width = zoom === 1 ? '100%' : (zoom * 100) + '%';
    svg.style.height = zoom === 1 ? '100%' : 'auto';
  };
  const tools = document.createElement('div');
  tools.className = 'diagram-tools';
  tools.append(
    button('−', 'Zoom out', () => zoomTo(zoom / 1.25)),
    button('+', 'Zoom in', () => zoomTo(zoom * 1.25)),
    button('Fit', 'Fit to the window', () => zoomTo(1)),
    button('Close', 'Close', () => large.close()),
  );
  large.onclick = (event) => { if (event.target === large) large.close(); };
  large.onkeydown = (event) => {
    if (event.key === '+' || event.key === '=') zoomTo(zoom * 1.25);
    else if (event.key === '-') zoomTo(zoom / 1.25);
    else if (event.key === '0') zoomTo(1);
  };
  document.body.append(large);
  for (const figure of figures) {
    const drawn = figure.querySelector('pre.mermaid svg');
    if (!drawn) continue;
    const open = () => { large.replaceChildren(tools, drawn.cloneNode(true)); zoomTo(1); large.showModal(); };
    const enlarge = Object.assign(document.createElement('button'), { type: 'button', className: 'diagram-enlarge', textContent: 'Enlarge' });
    enlarge.onclick = open;
    figure.querySelector('pre.mermaid').onclick = open;
    figure.append(enlarge);
  }
} catch {
  for (const figure of figures) figure.classList.add('diagram-failed');
}
</script>`;
}

/** Every file under a folder. */
export const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? filesUnder(path) : [path];
});

/**
 * Links in the pages under a folder of a built site to pages the site
 * doesn't have, each as `page → href`.
 *
 * @param {string} contentDir - The built site
 * @param {string} [under] - The folder in it whose pages to check; the whole site without one
 * @returns {string[]}
 */
export function brokenLinks(contentDir, under = '') {
  const folder = join(contentDir, under);
  if (!existsSync(folder)) return [];
  return filesUnder(folder).filter((file) => file.endsWith('.html')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/href="([^"]+)"/g)]
    .map(([, href]) => href)
    .filter((href) => !/^(https?:|mailto:|#|data:)/.test(href) && !existsSync(resolve(dirname(file), href.split('#')[0])))
    .map((href) => `${relative(contentDir, file).split(sep).join('/')} → ${href}`));
}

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
      // Nothing under it in the site's menu: its sections are on the page.
      navHtml: '',
      mainHtml: `<div class="page-with-sections"><div class="${RENDERED}">${drawDiagrams(body)}</div>${onThisPage(body)}</div>`,
      extraStyle: `${CONTENT_STYLE}${PROSE_STYLE}${ON_THIS_PAGE_STYLE}`,
    }));
  }
}
