/**
 * The site's colors, defined on every page of a built explorer, from the
 * set's settings over the defaults, and its fonts (theme.js).
 */

import { readFileSync, writeFileSync } from 'fs';
import { pagesUnder } from './paths.js';
import { themeColors, SURFACES, TYPE, FONT, MONO } from './theme.js';

const MARK = '<!-- the site\'s colors -->';

/**
 * Define the site's colors, fonts and type sizes on every page of a built explorer,
 * first in its head, so its own styles can use them.
 *
 * @param {string} contentDir - The built explorer
 * @param {Record<string, string>} [colors] - The set's, from its settings
 */
export function addColors(contentDir, colors) {
  const defined = Object.entries(themeColors(colors)).map(([name, value]) => `--color-${name}:${value};`).join('')
    + Object.entries(SURFACES).map(([name, value]) => `--${name}:${value};`).join('')
    + Object.entries(TYPE).map(([name, value]) => `--${name}:${value};`).join('')
    + `--font-sans:${FONT};--font-mono:${MONO};`;
  const style = `${MARK}<style>:root{${defined}}</style>`;
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(MARK) || !/<head[^>]*>/i.test(html)) continue;
    writeFileSync(page, html.replace(/<head[^>]*>/i, (head) => `${head}${style}`));
  }
}
