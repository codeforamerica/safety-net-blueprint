/**
 * A field as a row, the way every list of fields on the reference shows it:
 * its name, type and whether it's required on one line, the first sentence of
 * its description beside it, and what else there is about it a click away.
 * The API reference's fields, parameters and responses use it (api-reference.js),
 * and a ruleset's inputs and outputs (rules-docs/generate-html.js). How it
 * looks is OPERATION_STYLE's (operation-page.js).
 */

import { esc } from './html.js';
import { inlineMd } from './markdown.js';

/**
 * @param {object} row
 * @param {string} row.head - Its name and type, as HTML
 * @param {string} [row.first] - The first sentence of its description, as Markdown
 * @param {string} [row.line] - Or what goes beside it, as HTML
 * @param {string} [row.opened] - What a click opens, as HTML; none, and it doesn't open
 * @param {string} [row.id] - Its element id, for links to it
 */
export function fieldRow({ head, first = '', line: given = '', opened = '', id = '' }) {
  const said = given || (first ? inlineMd(first) : '');
  const line = `<span class="field-head">${opened ? '<span class="chevron">&#x25B6;</span>' : ''}${head}</span>${said ? `<span class="fdesc">${said}</span>` : ''}`;
  const attrs = id ? ` id="${esc(id)}"` : '';
  return opened
    ? `<div class="field"${attrs}><details><summary class="field-summary">${line}</summary><div class="field-more">${opened}</div></details></div>`
    : `<div class="field"${attrs}>${line}</div>`;
}

/** A field's type as plain text: `string · date`, `enum · TranscriptEntryKind` for one the contract names, or the schema it names. */
export function fieldType(type, format = '') {
  return `<span class="ftype">${esc(type)}${format ? ` · ${esc(format)}` : ''}</span>`;
}

/** Said of a field a request has to have. */
export const REQUIRED = `<span class="freq">required</span>`;
