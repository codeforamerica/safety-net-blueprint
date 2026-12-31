/**
 * The site's own header and footer, from its settings: the home page's
 * banner, with its title, tagline and links as buttons, and who makes and
 * publishes it below.
 */

import { esc } from './html.js';
import { COLORS, color } from './theme.js';
import { inlineMd } from './markdown.js';

/** A link the settings give, from a page `root` away from the site's root. */
const fromPage = (href, root) => (/^([a-z]+:|\/|#)/i.test(href) ? href : `${root}${href}`);

/** The site's title, on its home page. */
export const siteTitle = (config) => config.home?.title ?? `${config.name} Explorer`;

/**
 * The home page's banner, in the site's primary color, as the USWDS hero is:
 * its title, what it is, and its links (home.links) as buttons, the first the
 * main one.
 *
 * @param {object} config - The site's settings
 * @param {string} [root] - The site's root, from the page: '' or '../'
 */
export function siteHeader(config, root = '') {
  // What the site is, under its title; a sentence or two of Markdown.
  const tagline = config.home?.tagline ?? `Reference and tools for the ${config.name} contracts.`;
  const about = inlineMd(tagline).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => `<a href="${fromPage(href, root)}">${text}</a>`);
  const links = (config.home?.links ?? []).map((link, i) => `<a class="home-hero-button${i ? '' : ' home-hero-main'}" href="${esc(fromPage(link.href, root))}">${esc(link.label)}</a>`).join('');
  return `<section class="home-hero"><h1>${esc(siteTitle(config))}</h1><p class="home-hero-about">${about}</p>${links ? `<div class="home-hero-links">${links}</div>` : ''}</section>`;
}

export const HERO_STYLE = `
    .home-hero { background: ${color('primary')}; color: #fff; border-radius: 10px; padding: 2.25rem 2.5rem; margin: 0 0 2rem; }
    .home-hero h1 { margin: 0 0 .75rem; font-size: 2rem; font-weight: 800; line-height: 1.2; color: #fff; }
    .home-hero-about { margin: 0; max-width: 44rem; font-size: 1.15rem; line-height: 1.55; color: ${color('secondary-lighter')}; }
    .home-hero-about a { color: #fff; text-decoration: underline; }
    .home-hero-links { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
    .home-hero-button { display: inline-block; padding: .6rem 1.2rem; border-radius: 6px; font-weight: 700; text-decoration: none;
      color: #fff; border: 2px solid rgba(255,255,255,.7); }
    .home-hero-button:hover { background: rgba(255,255,255,.12); }
    .home-hero-main { background: #fff; color: ${color('primary')}; border-color: #fff; }
    .home-hero-main:hover { background: ${color('secondary-lighter')}; }`;

/** @param {object} config - The site's settings */
export function siteFooter(config) {
  // The site, and who publishes it. Its repository is the bar's GitHub link (site-menu.js).
  const organization = config.organization ?? { name: 'Code for America', url: 'https://codeforamerica.org' };
  const link = (text, url) => (url ? `<a href="${esc(url)}" style="color:${COLORS.midBlue};">${esc(text)}</a>` : esc(text));
  return `<p style="margin-top:2rem;font-size:var(--text-xs);color:${COLORS.textLight};">${esc(config.name)} · ${link(organization.name, organization.url)}</p>`;
}
