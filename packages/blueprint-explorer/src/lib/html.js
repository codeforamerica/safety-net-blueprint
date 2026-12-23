/**
 * Shared HTML helpers for all explorer build scripts.
 */

import { COLORS, FONT } from './theme.js';
import { POINTER } from './hidden-sections.js';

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
  return `<span style="font-size:9.5px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;padding:2px 7px;border-radius:3px;background:${c.bg};color:${c.color};border:1px solid ${c.border};flex-shrink:0;font-family:${FONT};">${esc(method.toUpperCase())}</span>`;
}

/** Render a colored schema type badge. */
export function typeBadge(type) {
  const base = type.startsWith('array') ? 'array' : type;
  const c = TYPE_STYLE[base] ?? { bg: '#f0f0f0', color: '#555' };
  return `<span style="font-size:10px;font-weight:600;padding:1px 6px;border-radius:3px;background:${c.bg};color:${c.color};font-family:var(--font-mono);">${esc(type)}</span>`;
}

/** Escape HTML special characters. */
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
 * A group given `open` folds: closed, it shows only its name, which opens it
 * when clicked, as a docs site's sidebar shows its sections; open, its items
 * too. An item with `items` of its own is a group inside the group, shown
 * the same way: by its label, or as a link when it has `href` too, such as a
 * doc with its decisions under it.
 *
 * @param {Array<{ label: string, href: string, open?: boolean, items: MenuItem[] }>} groups
 *   In the order they're shown; an item's count, if any, beside it, and the
 *   page it is, if any, marked
 * @returns {string}
 *
 * @typedef {{ label: string, href?: string, count?: number, current?: boolean, open?: boolean, items?: MenuItem[] }} MenuItem
 */
export function groupedMenu(groups) {
  // Indented a step more for each group it's inside, past the first, which the class indents.
  const indent = (depth) => (depth > 1 ? ` style="padding-left:${1.5 * depth}rem;"` : '');
  const item = ({ label, href: to, count, current, open, items }, depth) => (items
    ? fold(to
      ? `<a class="nav-link nav-group-item${current ? ' nav-active' : ''}" href="${esc(to)}"${indent(depth)}>${esc(label)}</a>`
      : `<span class="nav-link nav-subgroup"${indent(depth)}>${esc(label)}</span>`, items.map((child) => item(child, depth + 1)).join(''), open, 'nav-subsection')
    : `<a class="nav-link nav-group-item${current ? ' nav-active' : ''}" href="${esc(to)}"${indent(depth)}>${esc(label)}${count === undefined ? '' : ` <span class="nav-count">${count}</span>`}</a>`);
  const fold = (head, body, open, cls) => (open === undefined
    ? `<div class="${cls}">${head}${body}</div>`
    : `<details class="${cls} nav-fold"${open ? ' open' : ''}><summary>${head}</summary>${body}</details>`);
  return groups.map(({ label: name, href, open, items }) => fold(
    `<a class="nav-link nav-group" href="${esc(href)}">${esc(name)}</a>`,
    items.map((child) => item(child, 1)).join(''),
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
 * Where a page's header puts the bar of tabs across the top, which
 * addSiteTabs (site-tabs.js) fills once the site is built.
 */
export const SITE_TABS = '<!-- site tabs --><!-- /site tabs -->';

/**
 * Where a page's header puts the row of tabs of the context it's about,
 * which addContextTabs (context-tabs.js) fills on the pages about a context.
 * What the page puts at the row's end, such as its count and an Export
 * button, rides in it between end marks.
 *
 * @param {string} [end] - HTML
 */
export function contextTabs(end = '') {
  return `<!-- context tabs --><!-- end -->${end}<!-- /end --><!-- /context tabs -->`;
}
export const CONTEXT_TABS = contextTabs();

/** A description's first sentence: its first paragraph up to the first full stop. */
export function firstSentence(description) {
  const paragraph = String(description ?? '').trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ');
  return paragraph.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? paragraph;
}

/**
 * The band under the bar across the top that names what a page is about,
 * the same on every page: a small label above or before it, its title, a
 * sentence on it, what the page puts at the end, and under them, a context's
 * tabs (context-tabs.js).
 *
 * @param {{ title: string, label?: string, about?: string, end?: string, below?: string }} parts -
 *   HTML, but title, which is text
 */
export function titleBand({ title, label = '', about = '', end = '', below = '' }) {
  return `<header class="title-band" style="background:${COLORS.paleBlue};border-bottom:1px solid ${COLORS.lightBlue};padding:0.6rem 1.25rem ${below ? '0' : '0.7rem'};font-family:${FONT};">`
    + `<div style="display:flex;align-items:baseline;gap:0.6rem;flex-wrap:wrap;">`
    + (label ? `<span style="font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:${COLORS.textLight};">${label}</span>` : '')
    + `<span style="font-size:1.4rem;font-weight:800;color:${COLORS.darkBlue};">${esc(title)}</span>`
    + (about ? `<span style="font-size:13px;color:${COLORS.textLight};">${about}</span>` : '')
    + `<span class="title-end" style="margin-left:auto;display:flex;align-items:center;gap:10px;font-size:12px;color:${COLORS.textLight};white-space:nowrap;">${end}</span></div>`
    + below
    + '</header>';
}

/**
 * Render a page's breadcrumbs, under the bar across the top (site-tabs.js),
 * leading to the page's title below them. The site's name in that bar goes
 * home, so the breadcrumbs start at the page's section. They're shown only
 * when they lead somewhere: a page with nothing above it to go back to, such
 * as a section's first page, has the bar's tab for that, and a context's
 * page passes none, since its tabs say where it is.
 * @param {Array<{label: string, href?: string}>} segments
 *   Last segment is always rendered as plain text (current page).
 * @param {string} [contextEnd] - What a context's page puts at its tab row's end
 */
export function breadcrumb(segments, contextEnd = '') {
  if (!segments.slice(0, -1).some((seg) => seg.href)) return SITE_TABS + contextTabs(contextEnd);
  const sep = `<span style="opacity:0.5;">/</span>`;
  const parts = segments.map((seg, i) => {
    const isLast = i === segments.length - 1;
    if (isLast) {
      return `<a href="#" style="color:${COLORS.white};text-decoration:none;">${esc(seg.label)}</a>`;
    }
    if (!seg.href) {
      return `<span style="color:${COLORS.white};">${esc(seg.label)}</span>`;
    }
    return `<a href="${seg.href}" style="color:${COLORS.lightBlue};text-decoration:none;">${esc(seg.label)}</a>`;
  });
  return `${SITE_TABS}<div class="page-crumbs" style="background:${COLORS.darkBlue};padding:0.6rem 1.25rem 0;display:flex;align-items:center;gap:0.5rem;font-size:12px;font-family:${FONT};color:${COLORS.lightBlue};">${parts.join(sep)}</div>${contextTabs(contextEnd)}`;
}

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
  return `<span role="button" tabindex="0" data-expand-id="${eid}" style="${chipStyle}cursor:pointer;"><span class="chip-arrow" style="font-size:9px;opacity:0.7;">&#x25B6;</span> ${label}</span>`;
}

/** Inline &lt;code&gt; style for use inside dark header bars. */
export const HEADER_CODE_STYLE = `color:rgba(255,255,255,0.8);background:rgba(255,255,255,0.12);border:none;border-radius:3px;padding:0 4px;font-size:10px;`;

// ── Cross-artifact URL helpers ─────────────────────────────────────────────────
// One function per artifact type. Call sites pass a relative base so each page
// can resolve links from its own output location.

/** Compute the anchor ID for an API endpoint. */
export function apiEndpointSlug(method, path) {
  return `op-${method.toLowerCase()}-${path.replace(/\//g, '-').replace(/[{}]/g, '').replace(/--+/g, '-').replace(/^-|-$/g, '')}`;
}

/** URL to a registry's page in the annotations explorer. */
export function registryPageHref(field, base = '../annotations-explorer', registryDomain = null) {
  // A registry's page is its domain's and type's: two domains can each have one of a type.
  const typeSlug = (registryDomain ? `${registryDomain}-${field}` : field).replace(/[^a-z0-9]/gi, '-').toLowerCase();
  return `${base}/${typeSlug}.html`;
}

/** URL to an annotations-explorer entry. */
export function annotationsExplorerHref(field, entryId, base = '../annotations-explorer', registryDomain = null) {
  const entrySlug = String(entryId).replace(/[^a-z0-9]/gi, '-').toLowerCase();
  return `${registryPageHref(field, base, registryDomain)}#entry--${entrySlug}`;
}

/** URL to a data-dictionary field entry. */
export function dataDictFieldHref(domain, fieldPath, base = '../data-dictionaries') {
  return `${base}/${domain}.html#field-${encodeURIComponent(fieldPath)}`;
}

/** URL to an API reference endpoint. */
export function apiReferenceHref(domain, method, path, base = '../api-reference') {
  return `${base}/${domain}.html#${apiEndpointSlug(method, path)}`;
}

/**
 * A machine's object as it appears in anchors: `ApplicationMember` and
 * `application_member` are both `applicationmember`, so an annotation key and
 * a schema name land on the same machine.
 */
export function objectSlug(object) {
  return String(object).replace(/[^a-z0-9]/gi, '').toLowerCase();
}

/** The element id of a machine's action on its state-machine-docs page. */
export function actionAnchor(object, actionId) {
  return `action-${objectSlug(object)}-${actionId}`;
}

/** The element id of a machine's subscription to an event on its state-machine-docs page. */
export function subscriptionAnchor(object, eventType) {
  return `on-${objectSlug(object)}-${eventType}`;
}

/** URL to a state-machine-docs action. Actions are named per machine, so the machine is part of the anchor. */
export function stateMachineDocsHref(domain, object, actionId, base = '../state-machine-docs') {
  return `${base}/${domain}.html#${actionAnchor(object, actionId)}`;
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

const _relBadge = `font-size:10px;border:1px solid;border-radius:3px;padding:1px 6px;text-decoration:none;white-space:nowrap;`;

/** Monospace field-name link with underline on hover (API reference → data dictionary). */
export function fieldNameLink(name, href) {
  return `<a href="${esc(href)}" style="font-family:var(--font-mono);font-size:12px;font-weight:600;color:${COLORS.text};text-decoration:none;" onmouseover="this.style.textDecoration='underline'" onmouseout="this.style.textDecoration='none'">${esc(name)}</a>`;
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
 * Render a section+key usage chip linking to the artifact page where that annotation is used.
 * Used in the annotations explorer to show where each annotation entry appears.
 *
 * @param {string} section - annotation section (e.g. 'schema', 'operations', 'facts', 'events')
 * @param {string} key     - annotation key (e.g. 'application.submittedAt')
 * @param {string|null} href - link target; with none, plain text, not a chip
 */
export function usageChip(section, key, href) {
  const inner =
    `<span style="padding:1px 5px;background:#e8ecf5;color:${COLORS.midBlue};font-size:10px;font-weight:600;border-right:1px solid ${COLORS.sandDark};">${esc(section)}</span>` +
    `<code style="padding:1px 6px;background:#f8f9fc;font-size:11px;">${esc(key)}</code>`;
  const chipStyle = `display:inline-flex;align-items:center;gap:0;border:1px solid ${COLORS.sandDark};border-radius:4px;overflow:hidden;text-decoration:none;color:inherit;`;
  if (href) {
    return `<a href="${esc(href)}" style="${chipStyle}" onmouseover="this.style.borderColor='${COLORS.midBlue}'" onmouseout="this.style.borderColor='${COLORS.sandDark}'">${inner}</a>`;
  }
  // With nowhere to go, no border, so it doesn't look like something to press.
  return `<span>${esc(section)} <code>${esc(key)}</code></span>`;
}

/**
 * Render an array of annotation entry IDs as linked chips pointing to the annotations explorer.
 * Consuming pages must define CSS for the 'ann-chip' class.
 *
 * @param {string} field - annotation field name (e.g. 'programs', 'policies')
 * @param {string[]} values - array of entry IDs
 * @param {string} explorerBase - relative URL to the annotations-explorer directory
 * @param {function} [labelFn] - optional label transform, defaults to identity
 */
export function annotationChips(field, values, explorerBase, labelFn = v => String(v), registryDomain = null) {
  return values.map(v => {
    const href = annotationsExplorerHref(field, String(v), explorerBase, registryDomain);
    return `<a href="${esc(href)}" class="ann-chip">${esc(labelFn(v))}</a>`;
  }).join('');
}

/** Where an annotation explorer link goes from any section's page. */
const ANNOTATIONS_EXPLORER = '../annotations-explorer';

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
        parts.push(`<div class="ann-row">${label}<a class="ann-from" href="${esc(registryPageHref(field, ANNOTATIONS_EXPLORER, from))}">from the ${esc(field)} registry in ${esc(from)}</a>${annotationChips(field, value, ANNOTATIONS_EXPLORER, undefined, from)}</div>`);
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

/** The styles annotationRows needs. */
export const ANNOTATION_CSS = `
.card-ann { display: flex; flex-direction: column; gap: 0.3rem; }
.ann-reason { font-size: 0.78rem; color: #333; line-height: 1.5; margin: 0; }
.ann-row { display: flex; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; font-size: 0.75rem; }
.ann-row--col { align-items: flex-start; }
.ann-list { margin: 0; padding-left: 1.2rem; }
.ann-label {
  display: inline-block; font-size: 0.6rem; font-weight: 700;
  text-transform: uppercase; letter-spacing: 0.05em;
  border-radius: 3px; padding: 0.1rem 0.35rem; margin-right: 0.1rem;
  vertical-align: middle; white-space: nowrap; flex-shrink: 0;
  background: #F5F0ED; color: #6b4c3b; border: 1px solid ${COLORS.sandDark};
}
.ann-from { font-size: 0.65rem; color: #666; }
.ann-chip { text-decoration: none; background: ${COLORS.paleBlue}; color: ${COLORS.midBlue}; border: 1px solid ${COLORS.lightBlue}; }
.ann-chip:hover { background: ${COLORS.lightBlue}; }
.val-list code { font-size: 0.72rem; background: #f0f0f0; border-radius: 3px; padding: 0.05rem 0.3rem; color: #444; }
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
  const base = `font-size:9px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;padding:1px 6px;border-radius:100px;flex-shrink:0;`;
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
