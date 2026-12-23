/**
 * render.js
 *
 * Draws the overview of every domain, and each domain with its neighbors for
 * its context page, from the enriched explorer config.
 *
 * Exports: overviewSvg(pkgConfig, base), neighborsSvg(pkgConfig, domainId)
 */

import { relationshipsOf, dependencies } from './relationships.js';
import { color, FONT } from '../lib/theme.js';

// Set by overviewSvg() or neighborsSvg() before any helper function is called.
let config;

// ── Constants ──────────────────────────────────────────────────────────────

// Every domain is drawn alike: the contracts say which exist, not how far along they are.
const HEX_STYLE = { fill: color('secondary-lighter'), stroke: color('secondary'), sw: 2 };

// The color of what passes between domains, by kind, as each context page's legend shows it.
export const FLOW_COLOR = {
  event:     color('accent-cool'),
  api:       color('primary'),
  reference: '#64748b',
};

// The mark before each, as the legend shows it.
export const FLOW_MARK = { event: '⚡', api: '⇄', reference: '↗' };

/** The line between two domains, as the drawing and its legend draw it. */
export const LINE_COLOR = color('base-light');

/**
 * A relationship's line, small, for the legend: an arrow for a dependency,
 * dashed with no direction for a shared kernel.
 *
 * @param {'conformist'|'shared-kernel'} kind
 */
export function lineSample(kind) {
  const line = kind === 'conformist'
    ? `<line x1="1" y1="6" x2="24" y2="6" style="stroke:${LINE_COLOR}" stroke-width="2"/><path d="M22,2L29,6L22,10z" style="fill:${LINE_COLOR}"/>`
    : `<line x1="1" y1="6" x2="29" y2="6" style="stroke:${LINE_COLOR}" stroke-width="2" stroke-dasharray="6 4"/>`;
  return `<svg width="30" height="12" viewBox="0 0 30 12" aria-hidden="true" style="vertical-align:middle;">${line}</svg>`;
}

// ── Hex geometry helpers ───────────────────────────────────────────────────

const d2r  = deg => deg * Math.PI / 180;
const hcos = deg => Math.cos(d2r(deg));
const hsin = deg => Math.sin(d2r(deg));

/** Vertex string for a pointy-top hexagon centered at (cx, cy) with vertex-radius r. */
function hexPtsStr(cx, cy, r) {
  return Array.from({ length: 6 }, (_, k) =>
    `${(cx + r * hcos(30 + k * 60)).toFixed(1)},${(cy + r * hsin(30 + k * 60)).toFixed(1)}`
  ).join(' ');
}

/**
 * Point on the hex face nearest to angleDeg, extended outward by ext px.
 * For 0° (right) or 180° (left), this is exactly the flat-face midpoint.
 */
function hexFacePt(cx, cy, r, angleDeg, ext = 0) {
  const inr  = r * hcos(30);
  const face = Math.round(angleDeg / 60) * 60;
  const dist = inr / Math.cos(d2r(angleDeg - face)) + ext;
  return [cx + dist * hcos(angleDeg), cy + dist * hsin(angleDeg)];
}

/**
 * Wrap text into lines fitting maxPx at fontSize (character-count
 * approximation), at most maxLines of them, the last ending in an ellipsis
 * when the text runs past it, so it stays inside its hexagon.
 */
function wrapLines(str, maxPx, fontSize, maxLines = Infinity) {
  const charW = fontSize * 0.62;
  const max   = Math.floor(maxPx / charW);
  const words = (str || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (test.length > max && cur) { lines.push(cur); cur = w; }
    else cur = test;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s,.;:]*$/, '')}…`;
  return kept;
}

// ── SVG primitive helpers ──────────────────────────────────────────────────

/** Build a <text> SVG element string. */
function svgText(str, x, y, {
  anchor = 'start', size = 12, weight = 'normal', fill = '#111827', italic = false,
} = {}) {
  const wa = anchor !== 'start' ? ` text-anchor="${anchor}"` : '';
  const fw = weight !== 'normal' ? ` font-weight="${weight}"` : '';
  const fi = italic ? ` font-style="italic"` : '';
  return `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" font-size="${size}"${wa}${fw}${fi} style="fill:${fill}" font-family="${FONT}">${str}</text>`;
}

/** Build a hex <polygon>, with its stroke width (default the style's). */
function hexPoly(cx, cy, r, sw = HEX_STYLE.sw) {
  return `<polygon points="${hexPtsStr(cx, cy, r)}" style="fill:${HEX_STYLE.fill};stroke:${HEX_STYLE.stroke}" stroke-width="${sw}"/>`;
}

/** Render wrapped text lines centered at cx. Returns an array of svgText strings. */
function textBlock(cx, startY, lines, lh, size, fill, weight = 'normal') {
  return lines.map((line, i) =>
    svgText(line, cx, startY + i * lh, { anchor: 'middle', size, weight, fill })
  );
}

// ── Overview (SVG hex grid) ────────────────────────────────────────────────

function renderOverview(base) {
  const R_OV        = 100;  // hex vertex-radius — sized for readable text
  const COL_COUNT   = 4;
  const COL_SPACING = 310;  // center-to-center column distance
  const ROW_SPACING = 235;  // center-to-center row distance
  const GRID_TOP    = 30 + R_OV;  // the first row's center, with a margin

  const W = 1400;

  // Every domain, in a stable order, placed by its position in the list.
  //
  // The coordinates for this grid were computed here all along; the x and y
  // in the layout config were only ever read back to sort by, which made a
  // diagram config into a second register of which domains exist. It fell
  // out of step with the contracts and drew two domains that had been
  // deleted. Ordering alphabetically needs nobody to maintain anything.
  const sortedDomains = [...config.domains]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d, idx) => ({
      ...d,
      cx: Math.round((W - (COL_COUNT - 1) * COL_SPACING) / 2) + (idx % COL_COUNT) * COL_SPACING,
      cy: GRID_TOP + Math.floor(idx / COL_COUNT) * ROW_SPACING,
    }));

  // Tall enough for however many rows there are, so a domain added to the
  // contracts appears instead of being drawn past the bottom edge.
  const rows = Math.max(1, Math.ceil(sortedDomains.length / COL_COUNT));
  const H = GRID_TOP + (rows - 1) * ROW_SPACING + R_OV + 30;

  const parts = [];

  // Domain hexagons
  const inrOv   = R_OV * hcos(30);
  const LABEL_W = inrOv * 1.5;   // labels are short — generous budget
  const DESC_W  = inrOv * 1.45;  // descriptions are medium-length prose

  for (const d of sortedDomains) {
    const { cx, cy } = d;

    parts.push(`<a href="${base}domain_${d.id}.html">`);
    parts.push(hexPoly(cx, cy, R_OV));

    const labelLines = wrapLines(d.label, LABEL_W, 13);
    const descLines  = wrapLines(d.description || '', DESC_W, 9, 5);

    const LLH = 17, DLH = 12, GAP = 5;
    const totalH = labelLines.length*LLH + GAP + descLines.length*DLH;
    let ty = cy - totalH/2 + LLH * 0.8;

    parts.push(...textBlock(cx, ty, labelLines, LLH, 13, '#000000', 700));
    ty += labelLines.length*LLH + GAP;
    parts.push(...textBlock(cx, ty, descLines, DLH, 9, '#6b7280'));
    parts.push(`</a>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-width:${W}px;" role="img" aria-label="The contexts">\n${parts.join('\n')}\n</svg>`;
}

// ── A domain and its neighbors (for its context page) ─────────────────────

/**
 * A domain with the domains it calls, sends events to, hears from, refers to
 * or shares a kernel with: the domain in the middle, its neighbors on a
 * circle around it, each on its own spoke, so no line passes through another
 * neighbor, and what passes between them labeled on the spoke. The drawing
 * is as big as what it draws, no bigger.
 */
function renderNeighbors(domainId) {
  const CR = 80, PR = 64;           // center and neighbor hex radii
  const RADIUS = 270;               // center to each neighbor's center: room for the marks' labels, and neighbors apart
  const PAD = 24;

  const center = config.domains.find(d => d.id === domainId);
  if (!center) throw new Error(`Unknown domain: ${domainId}`);
  const domainMap = Object.fromEntries(config.domains.map(d => [d.id, d]));

  // What passes each way between the domain and each neighbor, and the
  // kernels they share.
  const byPartner = relationshipsOf(config, domainId);
  const partners = [...byPartner.keys()];
  if (!partners.length) return '';

  // Each neighbor on its own spoke, evenly around the circle: one to the
  // right, two either side, and an even number starting off the vertical, so
  // the first spokes lie across rather than up and down.
  const n = partners.length;
  const start = n % 2 === 0 && n > 2 ? 180 / n : 0;
  const CX = 0, CY = 0;
  const place = Object.fromEntries(partners.map((id, i) => {
    const angle = d2r(start + (i * 360) / n);
    return [id, [CX + RADIUS * Math.cos(angle), CY + RADIUS * Math.sin(angle)]];
  }));

  const parts = [
    `<defs><marker id="nb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" style="fill:${LINE_COLOR}"/></marker></defs>`,
  ];
  // What's drawn, for the drawing's size.
  const box = { x0: -CR, y0: -CR, x1: CR, y1: CR };
  const fit = (x0, y0, x1, y1) => { box.x0 = Math.min(box.x0, x0); box.y0 = Math.min(box.y0, y0); box.x1 = Math.max(box.x1, x1); box.y1 = Math.max(box.y1, y1); };

  // Lines, with how each depends on the other marked on them.
  for (const pid of partners) {
    const [px, py] = place[pid];
    fit(px - PR, py - PR, px + PR, py + PR);
    const angle = Math.atan2(py - CY, px - CX) * 180 / Math.PI;
    const [x1, y1] = hexFacePt(CX, CY, CR, angle, 4);
    const [x2, y2] = hexFacePt(px, py, PR, angle + 180, 4);
    const { kernels, ...flows } = byPartner.get(pid);
    const { uses, usedBy } = dependencies(flows);
    const dx = x2 - x1, dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    // At right angles to the spoke, to the right of it.
    const nx = -dy / length, ny = dx / length;
    // How, as marks only: the overview's table names what passes.
    const marksOf = (items) => ['event', 'api', 'reference'].filter((type) => items.some((item) => item.type === type))
      .map((type) => ({ text: FLOW_MARK[type], fill: FLOW_COLOR[type] }));
    // A line for each relationship, side by side: an arrow for each way one
    // depends on the other, pointing to the one depended on, with how marked
    // on it; and a dashed line with no direction for the kernels they share,
    // since neither is upstream.
    const lines = [
      ...(uses.length ? [{ to: true, marks: marksOf(uses) }] : []),
      ...(usedBy.length ? [{ to: false, marks: marksOf(usedBy) }] : []),
      ...(kernels.length ? [{ to: null, marks: [] }] : []),
    ];
    // Each line's label, as wide as its marks.
    const labelSize = (marks) => ({ w: 10 + marks.length * 14 + (marks.length - 1) * 4, h: 18 });
    // Lines apart by more than the widest label reaches across them, so a
    // label covers only its own line, however the spoke is turned.
    const reach = Math.max(0, ...lines.filter((line) => line.marks.length).map((line) => {
      const { w, h } = labelSize(line.marks);
      return (w * Math.abs(dy / length) + h * Math.abs(dx / length)) / 2;
    }));
    const GAP = Math.max(10, reach + 4);
    lines.forEach((line, i) => {
      const offset = (i - (lines.length - 1) / 2) * GAP;
      const ox = nx * offset, oy = ny * offset;
      const end = line.to === true ? ' marker-end="url(#nb-arrow)"' : line.to === false ? ' marker-start="url(#nb-arrow)"' : ' stroke-dasharray="6 4"';
      parts.push(`<line x1="${(x1 + ox).toFixed(1)}" y1="${(y1 + oy).toFixed(1)}" x2="${(x2 + ox).toFixed(1)}" y2="${(y2 + oy).toFixed(1)}" style="stroke:${LINE_COLOR}" stroke-width="2"${end}/>`);
      if (!line.marks.length) return;
      // Its marks in a label on it, as a diagram labels an edge: in the middle
      // of a line alone, and toward its tail when there are two, so two
      // arrows the opposite way each have theirs at their own end.
      const tail = line.to === false ? 1 : 0;
      const along = lines.filter((each) => each.marks.length).length > 1 ? Math.abs(tail - 0.3) : 0.5;
      const cx = x1 + dx * along + ox, cy = y1 + dy * along + oy;
      const { w, h } = labelSize(line.marks);
      const text = line.marks.map((m) => `<tspan style="fill:${m.fill}">${m.text}</tspan>`).join(' ');
      parts.push(`<rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w}" height="${h}" rx="${h / 2}" style="fill:#FFFFFF;stroke:${LINE_COLOR}" stroke-width="1"/>`);
      parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + 4.5).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700">${text}</text>`);
      fit(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    });
  }

  // Hexes: the neighbors, each opening its own page, and the domain.
  const hex = (d, cx, cy, r, big) => {
    const maxW = r * hcos(30) * 1.55;
    const lines = wrapLines(d.label, maxW, big ? 16 : 13);
    const desc = wrapLines(d.description || '', maxW, big ? 9.5 : 9, big ? 4 : 3);
    const LLH = big ? 19 : 16, DLH = 12, GAP = 5;
    let ty = cy - (lines.length * LLH + GAP + desc.length * DLH) / 2 + LLH * 0.8;
    const out = [hexPoly(cx, cy, r, big ? 3 : undefined)];
    out.push(...textBlock(cx, ty, lines, LLH, big ? 16 : 13, '#000000', 700));
    ty += lines.length * LLH + GAP;
    out.push(...textBlock(cx, ty, desc, DLH, big ? 9.5 : 9, '#6b7280'));
    return out;
  };
  for (const pid of partners) {
    const [px, py] = place[pid];
    parts.push(`<a href="domain_${pid}.html">`, ...hex(domainMap[pid], px, py, PR, false), '</a>');
  }
  parts.push(...hex(center, CX, CY, CR, true));

  const x = Math.floor(box.x0 - PAD), y = Math.floor(box.y0 - PAD);
  const W = Math.ceil(box.x1 + PAD) - x, H = Math.ceil(box.y1 + PAD) - y;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${W} ${H}" width="100%" style="display:block;max-width:${W}px;" role="img" aria-label="${center.label} and the domains it exchanges calls, events or references with, or shares a kernel with">\n${parts.join('\n')}\n</svg>`;
}

// ── Entry point ────────────────────────────────────────────────────────────

function useConfig(pkgConfig) {
  config = {
    events:        pkgConfig.events,
    apis:          pkgConfig.apis,
    references:    pkgConfig.references,
    kernels:       pkgConfig.kernels,
    domains:       pkgConfig.domains || [],
  };
}

/**
 * The overview, every domain on the hex grid, each opening its context's
 * page; the home page draws it (hub.js).
 *
 * @param {Object} pkgConfig  enriched explorer config (from resolveConfig())
 * @param {string} base       the context pages' folder, from the page it's on
 * @returns {string} SVG
 */
export function overviewSvg(pkgConfig, base) {
  useConfig(pkgConfig);
  return renderOverview(base);
}

/**
 * A domain and its neighbors, for its context page (context-page.js); empty
 * when it exchanges no calls or events with another domain, and shares no kernel.
 *
 * @param {Object} pkgConfig  enriched explorer config (from resolveConfig())
 * @param {string} domainId   the domain's snake_case id
 * @returns {string} SVG
 */
export function neighborsSvg(pkgConfig, domainId) {
  useConfig(pkgConfig);
  return renderNeighbors(domainId);
}
