/**
 * The site's own header and footer, from its settings: its title and
 * tagline above the home page, its featured links as cards at the top of the
 * page, and who makes and publishes it below. The home page has them, which is the context map, or with one
 * context, that context's overview.
 */

import { esc, titleBand } from './html.js';
import { COLORS } from './theme.js';
import { inlineMd } from './markdown.js';
import { cardsHeading, cardsHtml } from './cards.js';

/** A link the settings give, from a page `root` away from the site's root. */
const fromPage = (href, root) => (/^([a-z]+:|\/|#)/i.test(href) ? href : `${root}${href}`);

/** The site's title, on its home page. */
export const siteTitle = (config) => config.home?.title ?? `${config.name} Explorer`;

/**
 * @param {object} config - The site's settings
 * @param {string} [root] - The site's root, from the page: '' or '../'
 */
export function siteHeader(config, root = '') {
  // What the site is, under its title; a sentence or two of Markdown.
  const tagline = config.home?.tagline ?? `Reference and tools for the ${config.name} contracts.`;
  return titleBand({
    title: siteTitle(config),
    about: inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${fromPage(href, root)}" style="color:inherit;text-decoration:underline;">${text}</a>`),
  });
}

/**
 * The links the home page features (home.featured), as cards, the same as
 * the domains', under their heading.
 *
 * @param {object} config - The site's settings
 * @param {string} [root] - The site's root, from the page: '' or '../'
 * @returns {string} HTML, empty with none
 */
export function featuredCards(config, root = '') {
  const featured = config.home?.featured ?? {};
  const cards = cardsHtml((featured.links ?? []).map((link) => ({ label: link.label, href: fromPage(link.href, root) })));
  return cards ? `${featured.heading ? cardsHeading(featured.heading) : ''}${cards}` : '';
}

/** @param {object} config - The site's settings */
export function siteFooter(config) {
  // The site, and who publishes it. Its repository is the bar's GitHub link (site-menu.js).
  const organization = config.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };
  const link = (text, url) => (url ? `<a href="${esc(url)}" style="color:${COLORS.midBlue};">${esc(text)}</a>` : esc(text));
  return `<p style="margin-top:2rem;font-size:var(--text-xs);color:${COLORS.textLight};">${esc(config.name)} · ${link(organization.name, organization.url)}</p>`;
}
