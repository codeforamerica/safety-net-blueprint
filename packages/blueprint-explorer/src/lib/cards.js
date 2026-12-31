/**
 * Cards that each open a page, with a line saying what's there: the home
 * page's, a card for each domain (hub.js), and a domain's overview's, a card
 * for each of its parts (site-menu.js).
 */

import { esc } from './html.js';
import { COLORS } from './theme.js';

/** A group of cards' heading, such as the home page's Start here. */
export const cardsHeading = (text) => `<h2 class="cards-h">${esc(text)}</h2>`;

/**
 * A card is one link; one with links of its own, such as a domain's on the
 * home page, has its name as the link to its page and the others under its
 * line.
 *
 * @param {Array<{ label: string, href: string, about?: string, links?: Array<{ label: string, href: string }> }>} cards -
 *   About is plain text
 * @returns {string} HTML, empty with no cards
 */
export const cardsHtml = (cards) => (cards.length
  ? `<div class="link-cards">${cards.map(card).join('')}</div>`
  : '');

function card({ label, href, about, links = [] }) {
  const aboutHtml = about ? `<span class="link-card-about">${esc(about)}</span>` : '';
  if (!links.length) return `<a class="link-card" href="${esc(href)}"><span class="link-card-name">${esc(label)}</span>${aboutHtml}</a>`;
  return `<div class="link-card"><a class="link-card-name" href="${esc(href)}">${esc(label)}</a>${aboutHtml}`
    + `<span class="link-card-links">${links.map((link) => `<a href="${esc(link.href)}">${esc(link.label)}</a>`).join('')}</span></div>`;
}

export const CARDS_STYLE = `
    .link-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
    .link-card { display: block; background: ${COLORS.white}; border: 1px solid ${COLORS.sandDark}; border-radius: 8px; padding: 1rem 1.1rem; text-decoration: none; color: ${COLORS.text}; }
    .link-card:hover { border-color: ${COLORS.midBlue}; }
    .link-card-name { display: block; font-weight: 800; font-size: 1rem; color: ${COLORS.heading}; margin-bottom: 0.3rem; }
    .link-card-about { display: block; font-size: var(--text-sm); line-height: 1.5; color: ${COLORS.textLight}; }
    div.link-card:hover { border-color: ${COLORS.sandDark}; }
    a.link-card-name { text-decoration: none; }
    a.link-card-name:hover { text-decoration: underline; }
    .link-card-links { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; margin-top: 0.75rem; font-size: var(--text-sm); }
    .link-card-links a { color: ${COLORS.midBlue}; }
    .cards-h { margin: 0 0 0.6rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: ${COLORS.textLight}; }`;
