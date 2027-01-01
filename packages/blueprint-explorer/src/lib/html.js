/**
 * Shared HTML helpers for all explorer build scripts.
 */

import pluralize from 'pluralize';
import { COLORS, FONT } from './theme.js';
import { POINTER } from './hidden-sections.js';
import { registryEntryAnchor, registryPage } from './registries.js';

export const METHOD_STYLE = {
  get:     { bg: COLORS.lightGreen,  color: COLORS.deepGreen, border: COLORS.midGreen },
  post:    { bg: COLORS.paleBlue,    color: COLORS.darkBlue,  border: COLORS.midBlue  },
  patch:   { bg: COLORS.lightYellow, color: '#7A4800',        border: COLORS.warmYellow },
  put:     { bg: COLORS.lightYellow, color: '#7A4800',        border: COLORS.warmYellow },
  delete:  { bg: COLORS.lightRed,    color: '#7B0A11',        border: COLORS.richRed  },
  head:    { bg: '#f0f0f0',          color: '#444',           border: '#ccc' },
  options: { bg: '#f0f0f0',          color: '#444',           border: '#ccc' },
};

export const TYPE_STYLE = {
  string:  { bg: COLORS.lightGreen,  color: COLORS.deepGreen },
  integer: { bg: COLORS.paleBlue,    color: COLORS.darkBlue  },
  number:  { bg: COLORS.paleBlue,    color: COLORS.darkBlue  },
  boolean: { bg: COLORS.lightYellow, color: '#7A4800'        },
  object:  { bg: COLORS.sandMid,     color: '#6B3A2A'        },
  array:   { bg: COLORS.sandMid,     color: '#6B3A2A'        },
};

/** Render a colored HTTP method badge. */
export function methodBadge(method) {
  const m = method.toLowerCase();
  const c = METHOD_STYLE[m] ?? { bg: '#f0f0f0', color: '#444', border: '#ccc' };
  return `<span style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.07em;text-transform:uppercase;padding:2px 7px;border-radius:3px;background:${c.bg};color:${c.color};border:1px solid ${c.border};flex-shrink:0;font-family:${FONT};">${esc(method.toUpperCase())}</span>`;
}

/** Render a colored schema type badge. */
export function typeBadge(type) {
  const base = type.startsWith('array') ? 'array' : type;
  const c = TYPE_STYLE[base] ?? { bg: '#f0f0f0', color: '#555' };
  return `<span style="font-size:var(--code-sm);font-weight:600;padding:1px 6px;border-radius:3px;background:${c.bg};color:${c.color};font-family:var(--font-mono);">${esc(type)}</span>`;
}

/** Escape HTML special characters. */
/**
 * A page's title as the browser shows it: the site's name, then the page's,
 * or the page's alone for a site with no name.
 *
 * @param {{ name?: string }} config - The site's settings
 * @param {string} title - The page's, not escaped
 * @returns {string} Not escaped
 */
export const pageTitle = (config, title) => (config?.name ? `${config.name} — ${title}` : title);

/** Words joined as a sentence lists alternatives: a, b or c. */
export const orList = (items) => new Intl.ListFormat('en', { type: 'disjunction' }).format(items);

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * A left menu in groups, each group's name a link to where it starts, with
 * its items under it: the contexts on the pages across every context, each
 * opening its own page, and a context's state machines, each opening its
 * machine.
 *
 * A group given `open` folds: closed, it shows only its name, which opens and
 * closes it when clicked, as a docs site's sidebar shows its sections; open,
 * its items too, after its own page, `href`, under the label `page` (its
 * name by default) when no item is that page. An item with `items` of its
 * own is a group inside the group, shown the same way, such as a doc with its
 * decisions under it, or, when it doesn't fold, by its label, a link when it
 * has `href`.
 *
 * @param {Array<{ label: string, href: string, open?: boolean, current?: boolean, page?: string, items: MenuItem[] }>} groups
 *   In the order they're shown; an item's count, if any, beside it, and the
 *   page it is, if any, marked
 * @returns {string}
 *
 * @typedef {{ label: string, href?: string, count?: number, current?: boolean, open?: boolean, items?: MenuItem[] }} MenuItem
 */
export function groupedMenu(groups) {
  // Indented a step more for each group it's inside, past the first, which the class indents.
  const indent = (depth) => (depth > 1 ? ` style="padding-left:${0.7 * depth + 0.4}rem;"` : '');
  const link = (label, to, current, depth, count) => `<a class="nav-link nav-group-item${current ? ' nav-active' : ''}" href="${esc(to)}"${indent(depth)}>${esc(label)}${count === undefined ? '' : ` <span class="nav-count">${count}</span>`}</a>`;
  // A group that folds has its name fold it, and its page, if it has one the
  // items don't, first under it.
  const own = (label, to, current, items, depth) => (to && !items.some((child) => child.href === to) ? link(label, to, current, depth) : '');
  const item = ({ label, href: to, count, current, open, items }, depth) => (items
    ? (open === undefined
      ? fold(to ? link(label, to, current, depth) : `<span class="nav-link nav-subgroup"${indent(depth)}>${esc(label)}</span>`, items.map((child) => item(child, depth + 1)).join(''), open, 'nav-subsection')
      : fold(`<span class="nav-link nav-subgroup">${esc(label)}</span>`, own(label, to, current, items, depth + 1) + items.map((child) => item(child, depth + 1)).join(''), open, 'nav-subsection', depth))
    : link(label, to, current, depth, count));
  // A group that folds inside another lines its mark up with the items beside it.
  const fold = (head, body, open, cls, depth = 1) => (open === undefined
    ? `<div class="${cls}">${head}${body}</div>`
    : `<details class="${cls} nav-fold"${open ? ' open' : ''}><summary${depth > 1 ? ` style="padding-left:${0.7 * depth - 0.6}rem;"` : ''}>${head}</summary>${body}</details>`);
  return groups.map(({ label: name, href, open, current, page, items }) => fold(
    open === undefined ? `<a class="nav-link nav-group" href="${esc(href)}">${esc(name)}</a>` : `<span class="nav-link nav-group">${esc(name)}</span>`,
    (open === undefined ? '' : own(page ?? name, href, current, items, 1)) + items.map((child) => item(child, 1)).join(''),
    open,
    'nav-section',
  )).join('');
}

/** A ruleset's name as a reader sees it: `expeditedSnap` → `Expedited snap`. */
export function rulesetLabel(name) {
  return String(name ?? '').replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

/** Convert kebab-case or snake_case to Title Case. */
export function titleCase(str) {
  return String(str ?? '').replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * One of what a plural name names, as a title, such as a heading over one
 * record's fields: Transcription Sessions → Transcription Session,
 * transcript-subjects → Transcript Subject.
 */
export const singularTitle = (name) => pluralize.singular(titleCase(name));

/** A name in words, capitalized as a sentence: transcription-services → Transcription services. */
export function sentenceCase(str) {
  const words = String(str ?? '').replace(/[-_]/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Where a page's header puts the bar across the top, which addSiteMenu
 * (site-menu.js) fills once the site is built.
 */
export const SITE_BAR = '<!-- site bar --><!-- /site bar -->';

/**
 * Where a page's header puts the header of the domain it's about, which
 * addSiteMenu (site-menu.js) fills on a domain's pages: the way back to the
 * site and the domain, and the domain's name. What the page puts at its
 * end, such as its count and an Export button, rides in it between end
 * marks.
 *
 * @param {string} [end] - HTML
 */
export function contextHeader(end = '') {
  return `<!-- context header --><!-- end -->${end}<!-- /end --><!-- /context header -->`;
}

/** A description's first sentence: its first paragraph up to the first full stop. */
export function firstSentence(description) {
  return splitFirstSentence(description).first;
}

/**
 * A description as its first sentence and the rest, so a row can show the one
 * and open to the other. The first sentence ends at the first full stop of
 * its first paragraph that isn't an abbreviation's, as in "e.g." or "i.e.".
 *
 * @param {string|undefined} description - Markdown
 * @returns {{ first: string, rest: string }} The rest is Markdown, '' when there's none
 */
export function splitFirstSentence(description) {
  const text = String(description ?? '').trim();
  const [paragraph, ...paragraphs] = text.split(/\n\s*\n/);
  const flat = (paragraph ?? '').replace(/\s+/g, ' ');
  const end = flat.match(/^.*?(?<!\b(?:e\.g|i\.e|etc|vs))[.!?](?=\s|$)/)?.[0] ?? flat;
  const rest = [flat.slice(end.length).trim(), ...paragraphs].filter(Boolean).join('\n\n');
  return { first: end, rest };
}

/**
 * The band under the bar across the top that names what a page is about,
 * the same on every page: a small label above or before it, its title, a
 * sentence on it, what the page puts at the end, and anything under them.
 *
 * @param {{ title: string, label?: string, about?: string, end?: string, below?: string }} parts -
 *   HTML, but title, which is text
 */
export function titleBand({ title, label = '', about = '', end = '', below = '' }) {
  return `<header class="title-band" style="padding:0 0 ${below ? '0' : '0.8rem'};font-family:${FONT};">`
    + (label ? `<span style="display:block;font-size:var(--text-xs);font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--faint);margin-bottom:.15rem;">${label}</span>` : '')
    + `<div style="display:flex;align-items:baseline;gap:0.6rem;flex-wrap:wrap;">`
    + `<h1 style="font-size:1.4rem;font-weight:700;color:var(--ink);margin:0;">${esc(title)}</h1>`
    + `<span class="title-end" style="margin-left:auto;display:flex;align-items:center;gap:10px;font-size:var(--text-xs);color:var(--faint);white-space:nowrap;">${end}</span></div>`
    + (about ? `<p style="font-size:.95rem;color:var(--muted);margin:.3rem 0 0;max-width:46rem;">${about}</p>` : '')
    + below
    + '</header>';
}

/**
 * A page's breadcrumbs, under the bar across the top: the site, which goes
 * home, then the page's section and the page, as `segments` give them, the
 * last the page itself. addSiteMenu (site-menu.js) puts the site's name in,
 * and on a domain's page puts the domain's header in their place. A page
 * with none, the home page, has no breadcrumbs.
 *
 * @param {Array<{label: string, href?: string}>} segments
 * @param {string} [contextEnd] - What a domain's page puts at its header's end
 */
export function breadcrumb(segments, contextEnd = '') {
  if (!segments.length) return SITE_BAR + contextHeader(contextEnd);
  const sep = `<span style="opacity:0.5;margin:0 0.4rem;">/</span>`;
  const parts = segments.map((seg, i) => (i < segments.length - 1 && seg.href
    ? `<a href="${seg.href}">${esc(seg.label)}</a>`
    : `<span>${esc(seg.label)}</span>`));
  return `${SITE_BAR}<!-- crumbs --><div class="page-crumbs" style="${CRUMBS_STYLE}"><!-- home crumb --><!-- /home crumb -->${parts.join(sep)}</div><!-- /crumbs -->${contextHeader(contextEnd)}`;
}

/** The breadcrumbs' line. */
export const CRUMBS_STYLE = `padding:0 0 0.4rem;font-size:var(--text-sm);font-family:${FONT};color:var(--faint);`;

// ── Inline expand helpers ──────────────────────────────────────────────────

let _expandSerial = 0;
/** Allocate a unique expand ID for a chip/expand pair. */
export function nextEid() { return `exp-${_expandSerial++}`; }

/**
 * Render a pre-hidden expand block paired with a chip.
 * @param {string} eid        - ID from nextEid()
 * @param {string} contentHtml - inner HTML to show when expanded
 * @param {string} [style]    - additional inline CSS on the wrapper
 */
export function expandHidden(eid, contentHtml, style = '') {
  return `<div id="${eid}" style="display:none;border:1px solid #e0e0e0;border-radius:4px;overflow:hidden;background:#fff;${style}">${contentHtml}</div>`;
}

/** Render a chip that toggles an expand block via data-expand-id. No href — expands inline only. */
export function expandChip(label, eid, chipStyle) {
  return `<span role="button" tabindex="0" data-expand-id="${eid}" style="${chipStyle}cursor:pointer;"><span class="chip-arrow" style="font-size:var(--text-xs);opacity:0.7;">&#x25B6;</span> ${label}</span>`;
}

/** Inline &lt;code&gt; style for use inside dark header bars. */
export const HEADER_CODE_STYLE = `color:rgba(255,255,255,0.8);background:rgba(255,255,255,0.12);border:none;border-radius:3px;padding:0 4px;font-size:var(--text-xs);`;

// ── Cross-artifact URL helpers ─────────────────────────────────────────────────
// One function per artifact type. Call sites pass a relative base so each page
// can resolve links from its own output location.

/** Compute the anchor ID for an API endpoint. */
export function apiEndpointSlug(method, path) {
  return `op-${method.toLowerCase()}-${path.replace(/\//g, '-').replace(/[{}]/g, '').replace(/--+/g, '-').replace(/^-|-$/g, '')}`;
}

/** URL to a registry's page, among its domain's resources in the API reference (registries.js). */
export function registryPageHref(type, domain, base = '../api-reference') {
  return `${base}/${registryPage(domain, type)}.html`;
}

/** URL to an entry's row on its registry's page. */
export function registryEntryHref(type, entryId, domain, base = '../api-reference') {
  return `${registryPageHref(type, domain, base)}#${registryEntryAnchor(entryId)}`;
}

/** URL to a data-dictionary field entry. */
export function dataDictFieldHref(domain, fieldPath, base = '../data-dictionaries') {
  return `${base}/${domain}.html#field-${encodeURIComponent(fieldPath)}`;
}

/**
 * A machine's object as it appears in anchors: `ApplicationMember` and
 * `application_member` are both `applicationmember`, so an annotation key and
 * a schema name land on the same machine.
 */
export function objectSlug(object) {
  return String(object).replace(/[^a-z0-9]/gi, '').toLowerCase();
}




/** URL to a rules-docs ruleset page, optionally anchored to a fact. */
export function rulesDocsHref(domain, ruleset, factName = null, base = '../rules-docs') {
  return `${base}/${domain}-${ruleset}.html${factName ? `#fact-${factName}` : ''}`;
}

/**
 * URL to an event-catalog entry, on its domain's page: `intake.application.submitted`
 * is on intake.html. The domain is the part three from the end, after any bus
 * namespace (`ca.intake.…`) and before a version (`….v2`).
 */
export function eventCatalogHref(eventKey, base = '../event-catalog') {
  const parts = eventKey.split('.');
  if (/^v\d+$/.test(parts.at(-1))) parts.pop();
  return `${base}/${parts.at(-3) ?? parts[0]}.html#event-${eventKey}`;
}

// ── Cross-artifact link renderers ──────────────────────────────────────────────
// One function per link style. Styling is preserved exactly as-is per artifact.
// The badges only point somewhere, so they're marked POINTER: a site that hides
// their section loses them rather than keeping their text (hidden-sections.js).
// Pass an href from the URL helpers above; optionally pass extraStyle for
// caller-specific layout adjustments (margin, flex-shrink, font-size overrides).

const _relBadge = `font-size:var(--text-xs);border:1px solid;border-radius:3px;padding:1px 6px;text-decoration:none;white-space:nowrap;`;

/** Monospace field-name link with underline on hover (API reference → data dictionary). */
export function fieldNameLink(name, href) {
  return `<a href="${esc(href)}" style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.text};text-decoration:none;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${esc(name)}</a>`;
}

/** Purple badge link to a state machine action. */
export function stateMachineLink(href, title = '', extraStyle = '') {
  const titleAttr = title ? ` title="${esc(title)}"` : '';
  return `<a ${POINTER} href="${esc(href)}"${titleAttr} style="${_relBadge}background:#f0ecff;border-color:#d4c5f5;color:#6b4fa8;${extraStyle}">State machine →</a>`;
}

/** Blue badge link to a rules-docs page. */
export function rulesLink(href, title = '', extraStyle = '') {
  const titleAttr = title ? ` title="${esc(title)}"` : '';
  return `<a ${POINTER} href="${esc(href)}"${titleAttr} style="${_relBadge}background:#f0f7ff;border-color:#bfdbfe;color:#1d4ed8;${extraStyle}">Rules →</a>`;
}

/** Blue badge link to an API reference page. */
export function apiReferenceLink(href, label = 'API ref →', extraStyle = '', title = '') {
  const titleAttr = title ? ` title="${esc(title)}"` : '';
  return `<a ${POINTER} href="${esc(href)}"${titleAttr} style="${_relBadge}background:${COLORS.paleBlue};border-color:${COLORS.lightBlue};color:${COLORS.midBlue};${extraStyle}">${esc(label)}</a>`;
}


/**
 * A registry's entries, as chips that link to each one's row on its
 * registry's page. Consuming pages include ANNOTATION_CSS.
 *
 * @param {string} type - The registry's type, as the annotation field names it (e.g. 'policies')
 * @param {string[]} values - The entries' ids
 * @param {string} domain - The registry's domain
 */
export function annotationChips(type, values, domain) {
  return values.map((v) => `<a href="${esc(registryEntryHref(type, String(v), domain))}" class="ann-chip">${esc(String(v))}</a>`).join('');
}

// Longest an annotation value may be and still sit on a shared row. Program
// codes and field names fit; the interview questions annotations carry do
// not, and those read better stacked.
const INLINE_VALUE_MAX = 40;

/**
 * Everything annotated on one schema field, operation, event or fact, a row
 * each: a registry's entries as chips, with the registry they're from; short
 * values inline; long ones and titled links, such as sources, stacked.
 * Consuming pages include ANNOTATION_CSS.
 *
 * @param {object} ann - The key's annotations, field to value
 * @param {Map<string, string>} registries - Annotation fields backed by a registry, to the registry's domain (citedRegistries)
 * @param {(field: string) => boolean} [show] - Which annotation fields to show
 * @returns {string} The rows, or '' when there are none
 */
export function annotationRows(ann, registries = new Map(), show = () => true) {
  const parts = [];
  const text = (v) => String(v).replace(/\s+/g, ' ').trim();
  const isLink = (v) => v && typeof v === 'object' && typeof v.title === 'string';
  const href = (url) => (typeof url === 'string' && /^https?:\/\//.test(url) ? url : null);
  for (const [field, value] of Object.entries(ann ?? {})) {
    if (!show(field)) continue;
    const label = `<span class="ann-label">${esc(field.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase()))}</span>`;
    if (Array.isArray(value) && value.length > 0) {
      if (registries.has(field)) {
        const from = registries.get(field);
        parts.push(`<div class="ann-row">${label}<a class="ann-from" href="${esc(registryPageHref(field, from))}">from the ${esc(field)} registry in ${esc(from)}</a>${annotationChips(field, value, from)}</div>`);
      } else if (value.every(isLink)) {
        const items = value.map((v) => `<li>${href(v.url) ? `<a href="${esc(href(v.url))}">${esc(v.title)}</a>` : esc(v.title)}</li>`).join('');
        parts.push(`<div class="ann-row ann-row--col">${label}<ul class="ann-list">${items}</ul></div>`);
      } else if (value.length === 1) {
        parts.push(`<p class="ann-reason">${label}${esc(text(value[0]))}</p>`);
      } else {
        const values = value.map(text);
        // Short values go inline, as a field's allowed values do; long ones
        // stay stacked, since wrapping a sentence across a row is worse than a list.
        parts.push(values.every((v) => v.length <= INLINE_VALUE_MAX)
          ? `<div class="ann-row">${label}<span class="val-list">${values.map((v) => `<code>${esc(v)}</code>`).join(' ')}</span></div>`
          : `<div class="ann-row ann-row--col">${label}<ul class="ann-list">${values.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></div>`);
      }
    } else if (typeof value === 'string' && value.trim()) {
      parts.push(`<p class="ann-reason">${label}${esc(text(value))}</p>`);
    }
  }
  return parts.length ? `<div class="card-ann">${parts.join('')}</div>` : '';
}

/**
 * The annotations filed under a key and under the keys below it, such as a
 * field's and its values', each headed by the key as the generated client
 * reads it: `schema['transcriptEntry.speaker']`. Consuming pages include
 * ANNOTATION_CSS.
 *
 * @param {object} annotations - A domain's, from loadAnnotations
 * @param {string} section - `schema`, `operations`, `state-machine`, `registry`, `events` or `facts`
 * @param {string} key - The key, such as `transcriptEntry.speaker`
 * @param {(field: string) => boolean} [show] - Which annotation fields to show (the `annotations` setting)
 * @returns {string} HTML, or '' when nothing is annotated there
 */
export function annotationsUnder(annotations, section, key, show = () => true) {
  const entries = Object.entries(annotations?.[section] ?? {})
    .filter(([each]) => each === key || each.startsWith(`${key}.`))
    .map(([each, ann]) => [each, annotationRows(ann, annotations.registries, show)])
    .filter(([, rows]) => rows);
  if (!entries.length) return '';
  return `<div class="op-section annotations-section"><h4 class="op-h">Annotations</h4>${entries.map(([each, rows]) =>
    `<div class="ann-key"><code>${esc(section)}['${esc(each)}']</code>${rows}</div>`).join('')}</div>`;
}

/** The styles annotationRows needs. */
export const ANNOTATION_CSS = `
.card-ann { display: flex; flex-direction: column; gap: 0.3rem; }
.ann-reason { font-size: var(--text-sm); color: #333; line-height: 1.5; margin: 0; }
.ann-row { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; font-size: var(--text-xs); }
.ann-row--col { align-items: flex-start; }
.ann-list { margin: 0; padding-left: 1.2rem; }
.ann-label {
  display: inline-block; font-size: var(--text-xs); font-weight: 700;
  text-transform: uppercase; letter-spacing: 0.05em;
  border-radius: 3px; padding: 0.1rem 0.35rem; margin-right: 0.1rem;
  vertical-align: middle; white-space: nowrap; flex-shrink: 0;
  background: #F5F0ED; color: #6b4c3b; border: 1px solid ${COLORS.sandDark};
}
.ann-from { font-size: var(--text-xs); color: #666; }
.ann-chip { text-decoration: none; background: ${COLORS.paleBlue}; color: ${COLORS.midBlue}; border: 1px solid ${COLORS.lightBlue}; }
.ann-chip:hover { background: ${COLORS.lightBlue}; }
.val-list code { font-size: var(--text-xs); background: #f0f0f0; border-radius: 3px; padding: 0.05rem 0.3rem; color: #444; }
.ann-key { display: grid; grid-template-columns: minmax(12rem, max-content) 1fr; gap: 0.75rem; align-items: baseline; padding: 0.3rem 0; border-top: 1px solid #f0f0f0; }
.ann-key:first-of-type { border-top: 0; }
.ann-key > code { font-size: var(--text-xs); color: #555; }
`;

/**
 * Menu links grouped by what their names are part of: each name under the
 * part before its last dot, shown by the rest, one nav-section a group, in
 * the order the names come. Names without a dot are under ungroupedLabel,
 * or under no label when it's empty.
 *
 * @param {string[]} names
 * @param {(name: string, shown: string) => string} link - A name's nav-link
 * @param {string} [ungroupedLabel]
 */
export function navGroups(names, link, ungroupedLabel = '') {
  const groups = new Map();
  for (const name of names) {
    const dot = name.lastIndexOf('.');
    const group = dot > 0 ? name.slice(0, dot) : '';
    groups.set(group, [...(groups.get(group) ?? []), name]);
  }
  return [...groups].map(([group, list]) => {
    const label = group || ungroupedLabel;
    return `<div class="nav-section">${label ? `<div class="nav-section-label">${esc(label)}</div>` : ''}
      ${list.map((name) => link(name, group ? name.slice(group.length + 1) : name)).join('\n      ')}</div>`;
  }).join('\n    ');
}

/** Render a status badge for lifecycle phase status values. */
export function statusBadge(status) {
  const base = `font-size:var(--text-xs);font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:1px 6px;border-radius:100px;flex-shrink:0;`;
  if (status === 'implemented') {
    return `<span style="${base}background:rgba(0,173,147,0.25);color:#7ffff0;border:1px solid rgba(0,173,147,0.4);">Complete</span>`;
  }
  if (status === 'in-progress') {
    return `<span style="${base}background:rgba(194,192,232,0.2);color:${COLORS.lightBlue};border:1px solid rgba(194,192,232,0.3);">In progress</span>`;
  }
  if (status === 'stable') {
    return `<span style="${base}background:rgba(0,173,147,0.15);color:#5fcfb8;border:1px solid rgba(0,173,147,0.3);">Stable</span>`;
  }
  if (status === 'beta') {
    return `<span style="${base}background:rgba(90,120,220,0.15);color:#8aaaf0;border:1px solid rgba(90,120,220,0.3);">Beta</span>`;
  }
  if (status === 'alpha') {
    return `<span style="${base}background:rgba(194,192,232,0.12);color:#b0a8d8;border:1px solid rgba(194,192,232,0.2);">Alpha</span>`;
  }
  return `<span style="${base}background:rgba(233,204,190,0.15);color:#c8b0a0;border:1px solid rgba(233,204,190,0.25);">Planned</span>`;
}
