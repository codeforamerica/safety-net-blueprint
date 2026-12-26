/**
 * The site's own header and footer, from its settings: its title, tagline
 * and featured links above the home page, and who makes and publishes it
 * below. The home page has them, which is the context map, or with one
 * context, that context's overview.
 */

import { esc, titleBand } from './html.js';
import { COLORS } from './theme.js';
import { inlineMd } from './markdown.js';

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
  // The links the home page features, with a label before them (home.featured).
  const featured = config.home?.featured ?? {};
  const links = (featured.links ?? []).map((l) => `<a href="${esc(fromPage(l.href, root))}" style="color:${COLORS.darkBlue};text-decoration:none;background:${COLORS.white};border:1px solid ${COLORS.lightBlue};padding:0.15rem 0.7rem;border-radius:100px;font-size:var(--text-xs);font-weight:600;">${esc(l.label)}</a>`);
  return titleBand({
    title: siteTitle(config),
    about: inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${fromPage(href, root)}" style="color:inherit;text-decoration:underline;">${text}</a>`),
    end: links.length ? `${featured.heading ? `<span style="font-size:var(--text-xs);text-transform:uppercase;letter-spacing:0.04em;">${esc(featured.heading)}</span>` : ''}${links.join('')}` : '',
  });
}

/** @param {object} config - The site's settings */
export function siteFooter(config) {
  // Who publishes it.
  const organization = config.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };
  const link = (text, url) => (url ? `<a href="${esc(url)}" style="color:${COLORS.midBlue};">${esc(text)}</a>` : esc(text));
  return `<p style="margin-top:2rem;font-size:var(--text-xs);color:${COLORS.textLight};">${link(config.name, config.repository)} · ${link(organization.name, organization.url)}</p>`;
}
