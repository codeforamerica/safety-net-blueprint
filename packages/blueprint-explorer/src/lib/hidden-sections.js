/**
 * Links into what a site hides, the sections (sections.NAME.hide in the
 * settings) and the pages of hidden domains and resources (domains), since those aren't in
 * it. A link whose text means something on its own, such as a field name or
 * an event type, is shown as plain text. An element marked
 * with POINTER, a link or a phrase that only points somewhere, such as
 * "State machine →" or "See it work: …", is removed whole when it links into
 * a hidden section. Used by the build, on every page once every section is
 * written (site.js), and in the page, on what it draws itself
 * (try-it/what-ran.js, playground/build.js). Runs in Node and in the
 * browser: it uses only URL.
 */

/** The id of the element a page carries the hidden sections in, as JSON. */
export const HIDDEN_SECTIONS_ID = 'blueprint-hidden-sections';

/** The attribute that marks a link, or a phrase of links, as only pointing somewhere. */
export const POINTER = 'data-pointer';

/**
 * Whether a link goes into a hidden section.
 *
 * @param {string} href - The link as written
 * @param {string} pageUrl - The page it's on
 * @param {string} rootUrl - The site's root folder, ending in /
 * @param {string[]} hidden - The hidden sections' folders, and hidden pages, by their paths in the site
 */
export function linksIntoHidden(href, pageUrl, rootUrl, hidden) {
  if (!hidden.length || !href || href.startsWith('#')) return false;
  let url;
  try { url = new URL(href, pageUrl); } catch { return false; }
  if (!url.href.startsWith(rootUrl)) return false;
  // A hidden section is a folder; a hidden domain's page, a file.
  const path = decodeURIComponent(url.pathname.slice(new URL(rootUrl).pathname.length));
  return hidden.some((each) => path === each || path.startsWith(`${each}/`));
}

/** An attribute's value in an HTML start tag, with the entities esc() writes undone. */
const attribute = (attrs, name) => {
  const found = new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];
  return found?.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
};

/** Every link's href in a piece of HTML. */
const hrefsIn = (html) => [...html.matchAll(/<a\b([^>]*)>/g)].map(([, attrs]) => attribute(attrs, 'href'));

/**
 * An HTML page with each pointer into a hidden section removed, and each
 * other link into one replaced by its text.
 *
 * @param {string} html
 * @param {string} pageUrl - Where the page is
 * @param {string} rootUrl - The site's root folder, ending in /
 * @param {string[]} hidden
 */
export function unlinkHidden(html, pageUrl, rootUrl, hidden) {
  if (!hidden.length) return html;
  const intoHidden = (href) => linksIntoHidden(href, pageUrl, rootUrl, hidden);
  const pointers = new RegExp(`<(\\w+)\\b([^>]*\\b${POINTER}\\b[^>]*)>([\\s\\S]*?)<\\/\\1>`, 'g');
  return html
    .replace(pointers, (whole, tag, attrs, inner) => (hrefsIn(whole).some(intoHidden) ? '' : whole))
    .replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/g, (whole, attrs, inner) => (intoHidden(attribute(attrs, 'href')) ? inner : whole));
}

/**
 * The same, for an element the page draws. The hidden sections are the ones
 * the build wrote into the page.
 *
 * @param {Element} element
 * @param {string} rootUrl - The site's root folder, ending in /
 */
export function unlinkHiddenIn(element, rootUrl) {
  let hidden = [];
  try { hidden = JSON.parse(document.getElementById(HIDDEN_SECTIONS_ID)?.textContent ?? '[]'); } catch { /* none */ }
  if (!hidden.length) return element;
  const intoHidden = (link) => linksIntoHidden(link.getAttribute('href'), document.baseURI, rootUrl, hidden);
  for (const pointer of [...element.querySelectorAll(`[${POINTER}]`)]) {
    const links = pointer.matches('a[href]') ? [pointer] : [...pointer.querySelectorAll('a[href]')];
    if (links.some(intoHidden)) pointer.remove();
  }
  for (const link of element.querySelectorAll('a[href]')) {
    if (intoHidden(link)) link.replaceWith(...link.childNodes);
  }
  return element;
}
