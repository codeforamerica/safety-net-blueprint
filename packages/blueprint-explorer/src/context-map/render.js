/**
 * render.js
 *
 * Draws the overview of every domain, and each domain with its neighbors for
 * its context page, from the enriched explorer config.
 *
 * Exports: renderContextMap(pkgConfig, mapConfig, outDir), neighborsSvg(pkgConfig, domainId)
 */

import { writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';

// Set by renderContextMap() before any helper function is called.
let config;

// ── Constants ──────────────────────────────────────────────────────────────

const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

// Every domain is drawn alike: the contracts say which exist, not how far along they are.
const HEX_STYLE = { fill: '#E6EBF9', stroke: '#5650BE', sw: 2 };

// The color of what passes between domains, by kind, as each context page's legend shows it.
export const FLOW_COLOR = {
  event: '#00AD93',
  api:   '#2B1A78',
};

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
  return `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" font-size="${size}"${wa}${fw}${fi} fill="${fill}" font-family="${FONT}">${str}</text>`;
}

/** Build a hex <polygon>, with its stroke width (default the style's). */
function hexPoly(cx, cy, r, sw = HEX_STYLE.sw) {
  return `<polygon points="${hexPtsStr(cx, cy, r)}" fill="${HEX_STYLE.fill}" stroke="${HEX_STYLE.stroke}" stroke-width="${sw}"/>`;
}

/** Render wrapped text lines centered at cx. Returns an array of svgText strings. */
function textBlock(cx, startY, lines, lh, size, fill, weight = 'normal') {
  return lines.map((line, i) =>
    svgText(line, cx, startY + i * lh, { anchor: 'middle', size, weight, fill })
  );
}

// ── Standard header bar ────────────────────────────────────────────────────

/**
 * SVG elements for the shared 44px header bar (background, separator).
 * `leftParts` — SVG elements to place on it (e.g. the title).
 */
function headerBarParts(W, leftParts = []) {
  return [
    `<rect x="0" y="0" width="${W}" height="44" fill="#F3F3F3"/>`,
    `<line x1="0" y1="44" x2="${W}" y2="44" stroke="#E9CCBE" stroke-width="1"/>`,
    ...leftParts,
  ];
}

// ── Flow grouping (used by renderNeighbors) ───────────────────────────────

function groupIntoFlows(cfg) {
  const flowMap = new Map();

  for (const e of cfg.events || []) {
    const subs = Array.isArray(e.subscribers) ? e.subscribers : (e.subscribers ? [e.subscribers] : []);
    for (const sub of subs) {
      const key = `${e.publisher}\u2192${sub}`;
      if (!flowMap.has(key)) {
        flowMap.set(key, { from: e.publisher, to: sub, type: 'event', names: [] });
      }
      if (e.name) flowMap.get(key).names.push(e.name);
    }
  }

  for (const a of cfg.apis || []) {
    for (const caller of a.callers) {
      const key = `${caller}\u2192${a.domain}:api`;
      if (!flowMap.has(key)) {
        flowMap.set(key, { from: caller, to: a.domain, type: 'api', names: [] });
      }
      flowMap.get(key).names.push(a.call);
    }
  }

  return [...flowMap.values()];
}

// ── Overview (SVG hex grid) ────────────────────────────────────────────────

function renderOverview() {
  const R_OV        = 100;  // hex vertex-radius — sized for readable text
  const COL_COUNT   = 4;
  const COL_SPACING = 310;  // center-to-center column distance
  const ROW_SPACING = 235;  // center-to-center row distance
  const GRID_TOP    = 44 + 40 + R_OV;  // the first row's center: below the header bar, with a margin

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
  const H = GRID_TOP + (rows - 1) * ROW_SPACING + R_OV + 40;

  const parts = [
    `<rect x="0" y="0" width="${W}" height="${H}" fill="white"/>`,
    ...headerBarParts(W, [
      svgText(config.title || 'Context Map', 700, 27, { anchor: 'middle', size: 13, weight: 700, fill: '#000000' }),
    ]),
    `<g class="slide-nav">${svgText('Click a domain to explore', 12, 27, { anchor: 'start', size: 9, fill: '#9ca3af', italic: true })}</g>`,
  ];

  // Domain hexagons
  const inrOv   = R_OV * hcos(30);
  const LABEL_W = inrOv * 1.5;   // labels are short — generous budget
  const DESC_W  = inrOv * 1.45;  // descriptions are medium-length prose

  for (const d of sortedDomains) {
    const { cx, cy } = d;

    parts.push(`<g data-navigate="domain_${d.id}" cursor="pointer">`);
    parts.push(hexPoly(cx, cy, R_OV));

    const labelLines = wrapLines(d.label, LABEL_W, 13);
    const descLines  = wrapLines(d.description || '', DESC_W, 9, 5);

    const LLH = 17, DLH = 12, GAP = 5;
    const totalH = labelLines.length*LLH + GAP + descLines.length*DLH;
    let ty = cy - totalH/2 + LLH * 0.8;

    parts.push(...textBlock(cx, ty, labelLines, LLH, 13, '#000000', 700));
    ty += labelLines.length*LLH + GAP;
    parts.push(...textBlock(cx, ty, descLines, DLH, 9, '#6b7280'));
    parts.push(`</g>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" style="display:block">\n${parts.join('\n')}\n</svg>`;
}

// ── A domain and its neighbors (for its context page) ─────────────────────

/**
 * A domain with the domains it calls, sends events to or hears from, in a
 * row: the domain in the middle, its neighbors either side, and what passes
 * between them labeled on the line. More than four neighbors go on further
 * rows below. The drawing is as tall as its rows, no taller.
 */
function renderNeighbors(domainId) {
  const CR = 80, PR = 64;           // center and neighbor hex radii
  const STEP = 330;                 // center-to-center distance along a row
  const ROW = 250;                  // distance between rows
  const PER_ROW = 4;
  const PAD = 24;

  const center = config.domains.find(d => d.id === domainId);
  if (!center) throw new Error(`Unknown domain: ${domainId}`);
  const domainMap = Object.fromEntries(config.domains.map(d => [d.id, d]));

  // What passes each way between the domain and each neighbor.
  const byPartner = new Map();
  for (const f of groupIntoFlows(config)) {
    const dir = f.from === domainId ? 'out' : f.to === domainId ? 'in' : null;
    const pid = dir === 'out' ? f.to : f.from;
    if (!dir || pid === domainId || !domainMap[pid]) continue;
    const items = byPartner.get(pid) ?? { out: [], in: [] };
    items[dir].push(...f.names.map((name) => ({ name, type: f.type })));
    byPartner.set(pid, items);
  }
  const partners = [...byPartner.keys()].sort();
  if (!partners.length) return '';

  // The first row: half the neighbors left of the domain, half right.
  const first = partners.slice(0, PER_ROW);
  const rest = partners.slice(PER_ROW);
  const left = first.slice(0, Math.floor(first.length / 2));
  const right = first.slice(left.length);
  const cols = Math.max(left.length, right.length);
  const W = 2 * (cols * STEP + PR) + 2 * PAD;
  const CX = W / 2, CY = PAD + CR;
  const place = {};
  left.forEach((id, i) => { place[id] = [CX - (left.length - i) * STEP, CY]; });
  right.forEach((id, i) => { place[id] = [CX + (i + 1) * STEP, CY]; });
  for (let r = 0; r * PER_ROW < rest.length; r++) {
    const row = rest.slice(r * PER_ROW, (r + 1) * PER_ROW);
    row.forEach((id, i) => { place[id] = [CX + (i - (row.length - 1) / 2) * STEP, CY + (r + 1) * ROW]; });
  }
  const rows = 1 + Math.ceil(rest.length / PER_ROW);
  const H = CY + (rows - 1) * ROW + CR + PAD;

  const parts = [
    `<defs><marker id="nb-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#E9CCBE"/></marker></defs>`,
  ];

  // Lines, with what passes each way written along them.
  for (const pid of partners) {
    const [px, py] = place[pid];
    const angle = Math.atan2(py - CY, px - CX) * 180 / Math.PI;
    const [x1, y1] = hexFacePt(CX, CY, CR, angle, 4);
    const [x2, y2] = hexFacePt(px, py, PR, angle + 180, 4);
    const { out, in: inn } = byPartner.get(pid);
    const ends = `${out.length ? ' marker-end="url(#nb-arrow)"' : ''}${inn.length ? ' marker-start="url(#nb-arrow)"' : ''}`;
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#E9CCBE" stroke-width="2"${ends}/>`);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const label = (item) => {
      const isApi = item.type === 'api';
      const color = FLOW_COLOR[item.type];
      return { text: (isApi ? '⇄ ' : '⚡ ') + item.name, color, italic: isApi };
    };
    // Outgoing above the line, incoming below it, each headed by its direction.
    const LH = 13;
    const above = out.length ? [{ text: `${center.label} → ${domainMap[pid].label}`, color: '#94a3b8', head: true }, ...out.map(label)] : [];
    const below = inn.length ? [{ text: `${domainMap[pid].label} → ${center.label}`, color: '#94a3b8', head: true }, ...inn.map(label)] : [];
    above.forEach((l, i) => parts.push(svgText(l.text, mx, my - 8 - (above.length - 1 - i) * LH, { anchor: 'middle', size: l.head ? 9 : 10.5, weight: l.head ? 700 : 'normal', fill: l.color, italic: l.italic })));
    below.forEach((l, i) => parts.push(svgText(l.text, mx, my + 16 + i * LH, { anchor: 'middle', size: l.head ? 9 : 10.5, weight: l.head ? 700 : 'normal', fill: l.color, italic: l.italic })));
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

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H.toFixed(0)}" width="100%" style="display:block;max-width:${W}px;margin:0 auto;" role="img" aria-label="${center.label} and the domains it exchanges calls or events with">\n${parts.join('\n')}\n</svg>`;
}

// ── Entry point ────────────────────────────────────────────────────────────

function useConfig(pkgConfig, mapConfig = {}) {
  config = {
    title:         mapConfig.title,
    subtitle:      mapConfig.subtitle,
    events:        pkgConfig.events,
    apis:          pkgConfig.apis,
    domains:       pkgConfig.domains || [],
  };
}

/**
 * The overview, every domain on the hex grid.
 *
 * @param {Object} pkgConfig  enriched explorer config (from resolveConfig())
 * @param {Object} mapConfig  the diagram's title
 * @param {string} outDir     directory to write HTML fragment files into
 */
export function renderContextMap(pkgConfig, mapConfig, outDir) {
  useConfig(pkgConfig, mapConfig);

  mkdirSync(outDir, { recursive: true });

  const overviewHtml = renderOverview();
  writeFileSync(resolve(outDir, 'domains.html'), overviewHtml, 'utf8');
  console.error('Written: domains.html');
}

/**
 * A domain and its neighbors, for its context page (context-page.js); empty
 * when it exchanges no calls or events with another domain.
 *
 * @param {Object} pkgConfig  enriched explorer config (from resolveConfig())
 * @param {string} domainId   the domain's snake_case id
 * @returns {string} SVG
 */
export function neighborsSvg(pkgConfig, domainId) {
  useConfig(pkgConfig);
  return renderNeighbors(domainId);
}
