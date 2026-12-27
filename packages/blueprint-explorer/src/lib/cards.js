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
 * @param {Array<{ label: string, href: string, about?: string }>} cards - About is plain text
 * @returns {string} HTML, empty with no cards
 */
export const cardsHtml = (cards) => (cards.length
  ? `<div class="link-cards">${cards.map(({ label, href, about }) => `<a class="link-card" href="${esc(href)}"><span class="link-card-name">${esc(label)}</span>${about ? `<span class="link-card-about">${esc(about)}</span>` : ''}</a>`).join('')}</div>`
  : '');

export const CARDS_STYLE = `
    .link-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
    .link-card { display: block; background: ${COLORS.white}; border: 1px solid ${COLORS.sandDark}; border-radius: 8px; padding: 1rem 1.1rem; text-decoration: none; color: ${COLORS.text}; }
    .link-card:hover { border-color: ${COLORS.midBlue}; }
    .link-card-name { display: block; font-weight: 800; font-size: 1rem; color: ${COLORS.heading}; margin-bottom: 0.3rem; }
    .link-card-about { display: block; font-size: var(--text-sm); line-height: 1.5; color: ${COLORS.textLight}; }
    .cards-h { margin: 0 0 0.6rem; font-size: var(--text-xs); font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: ${COLORS.textLight}; }`;
