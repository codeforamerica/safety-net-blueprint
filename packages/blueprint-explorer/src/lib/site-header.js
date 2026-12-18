/**
 * The site's own header and footer, from its settings: its title, tagline
 * and featured links above the home page, and who makes and publishes it
 * below. The home page has them, which is the context map, or with one
 * context, that context's overview.
 */

import { esc } from './html.js';
import { COLORS } from './theme.js';
import { inlineMd } from './markdown.js';

/** A link the settings give, from a page `root` away from the site's root. */
const fromPage = (href, root) => (/^([a-z]+:|\/|#)/i.test(href) ? href : `${root}${href}`);

/** The site's title, on its home page. */
export const siteTitle = (config) => config.title ?? `${config.name} Explorer`;

/**
 * @param {object} config - The site's settings
 * @param {string} [root] - The site's root, from the page: '' or '../'
 */
export function siteHeader(config, root = '') {
  // What the site is, under its title; a sentence or two of Markdown.
  const tagline = config.tagline ?? `Reference and tools for the ${config.name} contracts.`;
  const links = (config.featured_links ?? []).map((l) => `<a href="${esc(fromPage(l.href, root))}" style="color:${COLORS.white};text-decoration:none;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.25);padding:0.15rem 0.7rem;border-radius:100px;font-size:12px;font-weight:600;">${esc(l.label)}</a>`);
  return `<div style="background:${COLORS.darkBlue};color:${COLORS.white};padding:0.75rem 1.25rem 0.9rem;display:flex;align-items:center;gap:0.75rem;flex-wrap:wrap;">
    <span style="font-size:1.1rem;font-weight:800;">${esc(siteTitle(config))}</span>
    <span style="font-size:13px;color:rgba(255,255,255,0.75);">${inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${fromPage(href, root)}" style="color:inherit;text-decoration:underline;">${text}</a>`)}</span>
    ${links.length ? `<span style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-left:auto;">${config.featured_heading ? `<span style="font-size:11px;color:rgba(255,255,255,0.5);text-transform:uppercase;letter-spacing:0.04em;align-self:center;">${esc(config.featured_heading)}</span>` : ''}${links.join('')}</span>` : ''}
  </div>`;
}

/** @param {object} config - The site's settings */
export function siteFooter(config) {
  // Who publishes it.
  const organization = config.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };
  const link = (text, url) => (url ? `<a href="${esc(url)}" style="color:${COLORS.midBlue};">${esc(text)}</a>` : esc(text));
  return `<p style="margin-top:2rem;font-size:12px;color:${COLORS.textLight};">${link(config.name, config.repository)} · ${link(organization.name, organization.url)}</p>`;
}
