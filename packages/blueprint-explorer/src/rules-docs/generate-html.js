/**
 * generate-html.js
 *
 * HTML output for rules-docs pages.
 * Generates each ruleset's page into the output directory; its domain's
 * items in the site's menu (lib/site-menu.js) lead to it.
 *
 * The graph visualisation reuses buildCandidateSubgraphSvg from the spike's
 * visualize-graph-html.js, with a thin adapter that converts the *-graph.yaml
 * structure into the data format those functions expect.
 *
 * Each ruleset page has a panel below the graph: the call that evaluates the
 * ruleset with the generated TypeScript client, its inputs an example's, and
 * the outputs they give. With the site's Try it on, the inputs are edited in
 * the call. Browser-side evaluation uses window.RulesEngine.evaluate exposed
 * by the rules-engine.js IIFE — no mock server required.
 */

import { writeFileSync } from 'fs';
import { join, relative } from 'path';
import { COLORS } from '../lib/theme.js';
import { esc, rulesetLabel, navGroups, registryEntryHref } from '../lib/html.js';
import { operationHref } from '../lib/api-pages.js';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { PALETTE, box, rawSvgElement } from '../lib/diagram.js';
import { renderCodeSamples, CODE_STYLE, CODE_SAMPLES_SCRIPT } from '../lib/operation-page.js';
import { namespaceOf, clientImport } from '../lib/typescript.js';

const ZOOM_BUTTON = 'font:inherit;font-size:var(--text-xs);min-width:28px;height:26px;padding:0 8px;border:1px solid #d1d5db;border-radius:4px;background:#fff;color:#374151;cursor:pointer;';

// ── Data adapter ──────────────────────────────────────────────────────────────
// Converts a *-graph.yaml document into nodes and what each one reads: inputs
// grouped by their top-level binding ("$.household.members[]" → "household"),
// then every fact.

function buildGraphData(graph) {
  const outputSet = new Set(graph.outputs);
  const inputNodes = [...new Set(Object.keys(graph.inputs).map(path => path.slice(2).split('.')[0]))];
  const reads = {};
  for (const [factName, deps] of Object.entries(graph.dependencies)) {
    const from = [...new Set(deps.map(dep => dep.startsWith('$.') ? dep.slice(2).split('.')[0] : dep))]
      .filter(dep => dep !== factName);
    if (from.length) reads[factName] = from;
  }
  return {
    nodes: [...inputNodes, ...Object.keys(graph.facts)],
    reads,
    inputNodes,
    inputSet: new Set(inputNodes),
    outputSet,
  };
}

// ── Layout ────────────────────────────────────────────────────────────────────
// On its side: inputs in the first column, every fact one column right of the
// furthest thing it reads (its longest path from an input), each node as level
// with what it reads as its neighbors allow, and each line from the right edge
// of what is read to the left edge of what reads it.
//
// These two functions are also written into the page, so the per-output view
// lays out a subset the same way the build laid out the whole. They take plain
// objects and use no template strings, so their source can be inlined as is.

function graphLayout(nodes, reads, inputs, widths) {
  var NODE_H = 44, V_GAP = 16, COL_GAP = 90, MARGIN = 20, STEP = NODE_H + V_GAP;
  var present = {};
  nodes.forEach(function (n) { present[n] = true; });
  var readsOf = function (n) { return (reads[n] || []).filter(function (m) { return present[m]; }); };

  // Column = longest path from an input. Validation refuses cycles; `visiting`
  // only keeps a malformed graph from recursing forever.
  var column = {}, visiting = {};
  inputs.forEach(function (n) { if (present[n]) column[n] = 0; });
  function columnOf(n) {
    if (column[n] !== undefined) return column[n];
    if (visiting[n]) return 0;
    visiting[n] = true;
    var from = readsOf(n);
    var c = from.length ? 1 + Math.max.apply(null, from.map(columnOf)) : 1;
    delete visiting[n];
    column[n] = c;
    return c;
  }
  nodes.forEach(columnOf);
  var columns = [];
  nodes.forEach(function (n) { (columns[column[n]] = columns[column[n]] || []).push(n); });
  columns = columns.filter(Boolean);

  // x: each column as wide as its widest node.
  var colX = [], x = MARGIN;
  columns.forEach(function (col) {
    colX.push(x);
    x += Math.max.apply(null, col.map(function (n) { return widths[n]; })) + COL_GAP;
  });

  // y: each node as near as it can get to the middle of what it reads, pushed
  // down past the one above, then the column shifted back by its average push.
  var centerY = {};
  columns.forEach(function (col) {
    var wanted = col.map(function (n, i) {
      var from = readsOf(n).filter(function (m) { return centerY[m] !== undefined; });
      var y = from.length ? from.reduce(function (sum, m) { return sum + centerY[m]; }, 0) / from.length : i * STEP;
      return { n: n, y: y };
    }).sort(function (a, b) { return a.y - b.y; });
    var last = -Infinity;
    var placed = wanted.map(function (w) { var at = Math.max(w.y, last + STEP); last = at; return { n: w.n, at: at, y: w.y }; });
    var drift = placed.reduce(function (sum, p) { return sum + (p.at - p.y); }, 0) / placed.length;
    placed.forEach(function (p) { centerY[p.n] = p.at - drift; });
  });
  var top = Math.min.apply(null, Object.keys(centerY).map(function (n) { return centerY[n]; })) - NODE_H / 2;
  var pos = {}, bottom = 0;
  columns.forEach(function (col, c) {
    col.forEach(function (n) {
      pos[n] = { x: colX[c], y: centerY[n] - NODE_H / 2 - top + MARGIN };
      bottom = Math.max(bottom, pos[n].y + NODE_H);
    });
  });
  return { pos: pos, width: x - COL_GAP + MARGIN, height: bottom + MARGIN };
}

function graphEdgePath(from, to, pos, widths) {
  var NODE_H = 44;
  var x1 = pos[from].x + widths[from], y1 = pos[from].y + NODE_H / 2;
  var x2 = pos[to].x - 2, y2 = pos[to].y + NODE_H / 2;
  var bend = Math.max(24, (x2 - x1) / 2);
  return 'M' + x1 + ',' + y1 + ' C' + (x1 + bend) + ',' + y1 + ' ' + (x2 - bend) + ',' + y2 + ' ' + x2 + ',' + y2;
}

// ── SVG graph ─────────────────────────────────────────────────────────────────
// Each node carries where the build put it and its width, so the per-output
// view can move it, and each line has an arrowhead. The SVG fills a viewport the
// page zooms and pans (see the script below), so a large ruleset stays readable.

const CHAR_W = 7.2, H_PAD = 28;

function nodeWidths(nodes) {
  const shortOf = n => n.split('.').slice(-2).join('.');
  const shortCounts = new Map();
  for (const n of nodes) shortCounts.set(shortOf(n), (shortCounts.get(shortOf(n)) ?? 0) + 1);
  const labels = {}, widths = {};
  for (const n of nodes) {
    labels[n] = shortCounts.get(shortOf(n)) === 1 ? shortOf(n) : n;
    widths[n] = Math.max(140, Math.ceil(labels[n].length * CHAR_W) + H_PAD);
  }
  return { labels, widths };
}

function buildGraphSvg(graph, markerId) {
  const { nodes, reads, inputNodes, inputSet, outputSet } = buildGraphData(graph);
  if (!nodes?.length) return '';

  const nodeStyle = n => {
    if (inputSet.has(n))  return PALETTE.teal;
    if (outputSet.has(n)) return PALETTE.navy;
    return PALETTE.amber;
  };

  const { labels, widths } = nodeWidths(nodes);
  const { pos, width, height } = graphLayout(nodes, reads, inputNodes, widths);

  const parts = [];
  for (const [to, froms] of Object.entries(reads)) {
    for (const from of froms) {
      if (!pos[from] || !pos[to]) continue;
      parts.push(`<path class="sg-edge" data-from="${esc(from)}" data-to="${esc(to)}" d="${graphEdgePath(from, to, pos, widths)}" fill="none" stroke="#6b7280" stroke-width="1.5" marker-end="url(#arrow)"/>`);
    }
  }
  for (const n of nodes) {
    const p = pos[n]; if (!p) continue;
    const { svg: boxSvg } = box(p.x, p.y, widths[n], labels[n], null, [], nodeStyle(n));
    parts.push(`<g class="sg-node" data-node="${esc(n)}" data-x="${p.x}" data-y="${p.y}" title="${esc(n)}" style="cursor:pointer">${boxSvg}</g>`);
  }

  // The viewport script sets the viewBox; the SVG fills the viewport.
  const svg = rawSvgElement(markerId, width, height, parts.join('\n'));
  return svg
    .replace(`width="${width}"`, `width="100%" data-graph-width="${width}"`)
    .replace(`height="${height}"`, `height="100%" data-graph-height="${height}" preserveAspectRatio="xMidYMid meet" style="display:block;"`);
}

// ── Input template builder ─────────────────────────────────────────────────────
// Builds a nested JSON object from graph.inputs paths so users see the exact
// structure to fill in. Arrays → [], booleans → false, numbers → 0, strings → "".

function leafValue(type) {
  if (type === 'boolean') return false;
  if (type === 'number' || type === 'integer') return 0;
  if (type === 'array') return [];
  if (type === 'object') return {};
  return '';
}

function buildInputTemplate(inputs) {
  const root = {};
  for (const [path, def] of Object.entries(inputs)) {
    const parts = path.slice(2).split('.');
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i].replace(/\[\]$/, '');
      if (!cur[key]) cur[key] = {};
      cur = cur[key];
    }
    const lastKey = parts[parts.length - 1].replace(/\[\]$/, '');
    cur[lastKey] = leafValue(def?.type);
  }
  return root;
}

// ── Detail strip (full-width, between graph and columns) ──────────────────────
// Hidden by default; appears when a node is clicked.

function renderDetailStrip() {
  return `<div id="detail-strip" style="display:none;border:1px solid #e5e7eb;border-radius:6px;background:#fff;padding:16px;margin-top:8px;">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
    <div id="detail-strip-content" style="flex:1;min-width:0;"></div>
    <button onclick="closeDetail()" style="flex-shrink:0;background:none;border:none;color:#9ca3af;cursor:pointer;font-size:16px;line-height:1;padding:0;">✕</button>
  </div>
</div>`;
}

// ── Two-column panel: Inputs (left) + Outputs (right) ─────────────────────────
// The inputs are in the call that evaluates them with the generated
// TypeScript client. With the site's Try it off (control-panel.js), the
// reference: the call reads as code, and the example nav picks its inputs.
// With it on, the inputs are edited in the call, starting from the example
// shown, and the outputs follow as they change; turning it off puts the
// example back.

/** The call that evaluates a ruleset with the generated client, split where its inputs go. */
const clientEvaluate = (graph) => {
  const namespace = namespaceOf(graph.domain);
  return [`${clientImport(namespace)}\n\nconst result = ${namespace}.Rules.${graph.ruleset}.evaluate(`, ');'];
};

function renderBottomPanel(graph, examples) {
  const template = buildInputTemplate(graph.inputs);
  const hasExamples = examples.length > 0;
  const initialJson = hasExamples
    ? JSON.stringify(examples[0].inputs, null, 2)
    : JSON.stringify(template, null, 2);
  const [before, after] = clientEvaluate(graph);
  const examplesNav = hasExamples ? `
  <div id="example-nav" style="display:flex;align-items:flex-start;gap:6px;margin-bottom:8px;">
    <button onclick="loadExample(-1)" style="flex-shrink:0;padding:2px 8px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:var(--text-sm);line-height:1;margin-top:1px;">‹</button>
    <span id="example-label" style="font-size:var(--text-xs);color:#374151;flex:1;">${esc(examples[0].description)}</span>
    <button onclick="loadExample(1)" style="flex-shrink:0;padding:2px 8px;border:1px solid #d1d5db;border-radius:4px;background:#fff;cursor:pointer;font-size:var(--text-sm);line-height:1;margin-top:1px;">›</button>
  </div>` : '';

  // The inputs are edited in the code, between its parentheses; this holds their text.
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid #e5e7eb;border-radius:6px;margin-top:8px;background:#fafafa;">

  <div style="padding:16px;border-right:1px solid #e5e7eb;">
    <div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:6px;">Inputs</div>
    ${examplesNav}
    <p style="font-size:var(--text-xs);color:#555;margin:0 0 6px;">The generated client can evaluate this ruleset itself, with no request to the service:</p>
    ${renderCodeSamples([{ lang: 'TypeScript', source: before + initialJson + after }])}
    <textarea id="eval-inputs" hidden>${esc(initialJson)}</textarea>
  </div>

  <div style="padding:16px;">
    <div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:8px;">Outputs</div>
    <div id="eval-errors" style="margin-bottom:6px;font-size:var(--code-sm);color:#991b1b;font-family:var(--font-mono);display:none;white-space:pre-wrap;"></div>
    <div id="eval-results-body" style="font-family:var(--font-mono);font-size:var(--code-sm);color:#9ca3af;">Evaluating…</div>
  </div>

</div>`;
}

// ── Page shell ────────────────────────────────────────────────────────────────

/**
 * A ruleset's page: its graph, and a menu that shows every fact or one
 * output and what it depends on.
 */
function shell(title, body, contextEnd, outputs) {
  // Outputs grouped by the object they're in, such as flagged and risks.
  const link = (output, shown) => `<a class="nav-link rules-view" href="#output-${encodeURIComponent(output)}" title="${esc(output)}">${esc(shown)}</a>`;
  const navHtml = `<div class="nav-section"><div class="nav-section-label">${esc(title)}</div>
      <a class="nav-link rules-view" href="#all-facts">Every fact</a></div>
    ${navGroups(outputs, link, 'Outputs')}`;
  return twoColumnPage({
    title: `${title} — Rules Docs`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd,
    navHtml,
    mainHtml: `<script src="rules-engine.js"></script>\n<div style="max-width:1100px;">${body}</div>`,
    navSearch: true,
    navWidth: 260,
    extraStyle: `${CONTENT_STYLE}
    ${CODE_STYLE}
    #content { font-size: var(--text); line-height: 1.6; }
    #sidebar a.rules-view { word-break: break-word; }
    .ann-chip { display:inline-block; font-size:var(--text-xs); font-weight:600; padding:2px 6px; border-radius:3px; background:var(--color-secondary-lighter); color:var(--color-primary); border:1px solid var(--color-secondary-light); margin-right:4px; margin-bottom:4px; text-decoration:none; } .ann-chip:hover { background:#d4daf5; }`,
  });
}

// ── Legend ────────────────────────────────────────────────────────────────────

function legendHtml() {
  const items = [
    { style: PALETTE.teal,  label: 'Input' },
    { style: PALETTE.amber, label: 'Intermediate fact' },
    { style: PALETTE.navy,  label: 'Output' },
  ];
  return `<div style="display:flex;gap:16px;margin-bottom:12px;align-items:center;">
  ${items.map(({ style, label }) =>
    `<span style="display:inline-flex;align-items:center;gap:6px;font-size:var(--text-xs);color:#374151;">
      <span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${style.fill};border:1.5px solid ${style.stroke};"></span>${esc(label)}
    </span>`
  ).join('')}
  <span style="font-size:var(--text-xs);color:#9ca3af;margin-left:8px;">Click a node to see its expression and annotations</span>
</div>`;
}

// ── Per-ruleset page ──────────────────────────────────────────────────────────

export function generateRulesetHtml(graph, annotations, registries, examples, rulesetInputs, opts) {
  const { endpointInfo, registryDomains = new Map() } = opts;
  const rulesetName = graph.ruleset;

  let apiLinkHtml = '';
  if (endpointInfo) {
    const { path, method, page } = endpointInfo;
    apiLinkHtml = `<a href="${operationHref(page, method, path)}" style="color:${COLORS.midBlue};text-decoration:none;">API endpoint →</a>`;
  }

  const svgHtml = buildGraphSvg(graph, `arrow-${rulesetName}`);
  const graphData = buildGraphData(graph);
  const graphLayoutJson = JSON.stringify({
    nodes: graphData.nodes,
    reads: graphData.reads,
    inputs: graphData.inputNodes,
    widths: nodeWidths(graphData.nodes).widths,
  });
  const detailStripHtml = renderDetailStrip();
  const bottomHtml = renderBottomPanel(graph, examples);

  // Serialize graph + annotations + examples + ruleset inputs schema for inline JS
  const graphJson = JSON.stringify(graph);
  const annotJson = JSON.stringify(annotations);
  const registriesJson = JSON.stringify(registries);
  const examplesJson = JSON.stringify(examples);
  const rulesetInputsJson = JSON.stringify(rulesetInputs);
  const registryFieldsJson = JSON.stringify(Object.fromEntries(registryDomains));
  // Each cited entry's row on its registry's page.
  const entryHrefsJson = JSON.stringify(Object.fromEntries([...registryDomains].map(([field, domain]) => [field,
    Object.fromEntries(Object.keys(registries[field] ?? {}).map((id) => [id, registryEntryHref(field, id, domain)]))])));

  const body = `

${legendHtml()}
<div class="graph-viewport" style="position:relative;height:440px;border:1px solid #e5e7eb;border-radius:6px;background:#fff;overflow:hidden;cursor:grab;touch-action:none;">
  ${svgHtml}
  <div style="position:absolute;top:8px;right:8px;display:flex;gap:4px;">
    <button type="button" class="graph-zoom" data-zoom="in" title="Zoom in" style="${ZOOM_BUTTON}">+</button>
    <button type="button" class="graph-zoom" data-zoom="out" title="Zoom out" style="${ZOOM_BUTTON}">&minus;</button>
    <button type="button" class="graph-zoom" data-zoom="fit" title="Show the whole graph" style="${ZOOM_BUTTON}">Fit</button>
  </div>
  <div style="position:absolute;bottom:6px;left:10px;font-size:var(--text-xs);color:#9ca3af;pointer-events:none;">Scroll to zoom, drag to move</div>
</div>
${detailStripHtml}
${bottomHtml}

<script>
const GRAPH = ${graphJson};
const GRAPH_LAYOUT = ${graphLayoutJson};
${graphLayout.toString()}
${graphEdgePath.toString()}
const ANNOTATIONS = ${annotJson};
const REGISTRIES = ${registriesJson};
const EXAMPLES = ${examplesJson};
const RULESET_INPUTS = ${rulesetInputsJson};
// Each annotation field backed by a registry, with the domain whose registry it is.
const REGISTRY_FIELDS = new Map(Object.entries(${registryFieldsJson}));
// Each of their entries' rows on its registry's page.
const REGISTRY_ENTRY_HREFS = ${entryHrefsJson};
const CLIENT_CALL = ${JSON.stringify(clientEvaluate(graph))};
const STARTING_INPUTS = document.getElementById('eval-inputs').value;
let exampleIndex = 0;
let isExperimentMode = false;

// The client's call, with the inputs as they are now between its
// parentheses, where they're edited; redrawn unless they're what was just typed.
const inputsEdit = Object.assign(document.createElement('span'), { className: 'body-edit', spellcheck: false });
inputsEdit.contentEditable = 'false';
function showCode({ typed = false } = {}) {
  const pre = document.querySelector('.code-samples pre');
  const inputs = document.getElementById('eval-inputs').value.trim();
  pre.dataset.copy = CLIENT_CALL[0] + inputs + CLIENT_CALL[1];
  if (!typed) inputsEdit.textContent = inputs;
  if (inputsEdit.parentNode !== pre) pre.replaceChildren(document.createTextNode(CLIENT_CALL[0]), inputsEdit, document.createTextNode(CLIENT_CALL[1]));
}
inputsEdit.addEventListener('input', () => {
  if (!isExperimentMode) return;
  document.getElementById('eval-inputs').value = inputsEdit.textContent;
  try { JSON.parse(inputsEdit.textContent); inputsEdit.classList.remove('invalid'); } catch { inputsEdit.classList.add('invalid'); }
  showCode({ typed: true });
  runEval();
});

function loadExample(delta) {
  if (!EXAMPLES.length || isExperimentMode) return;
  exampleIndex = (exampleIndex + delta + EXAMPLES.length) % EXAMPLES.length;
  const ex = EXAMPLES[exampleIndex];
  document.getElementById('eval-inputs').value = JSON.stringify(ex.inputs, null, 2);
  const label = document.getElementById('example-label');
  if (label) { label.textContent = ex.description; label.title = ex.description; }
  showCode();
  // The examples can start alike, so the code shows it changed.
  flashHighlight(document.querySelector('.code-samples pre'), '#4b4390');
  runEval();
}

function enterExperimentMode() {
  isExperimentMode = true;
  inputsEdit.contentEditable = 'plaintext-only';
  const nav = document.getElementById('example-nav');
  if (nav) nav.style.display = 'none';
}

function resetToExample() {
  isExperimentMode = false;
  const textarea = document.getElementById('eval-inputs');
  const nav = document.getElementById('example-nav');
  inputsEdit.contentEditable = 'false';
  inputsEdit.classList.remove('invalid');
  if (EXAMPLES.length) {
    const ex = EXAMPLES[exampleIndex];
    textarea.value = JSON.stringify(ex.inputs, null, 2);
    const label = document.getElementById('example-label');
    if (label) { label.textContent = ex.description; label.title = ex.description; }
  } else {
    textarea.value = STARTING_INPUTS;
  }
  if (nav) nav.style.display = '';
  showCode();
  runEval();
}

// The site's Try it switch (control-panel.js): on, the inputs are editable,
// and the outputs and the code follow them as they change.
const followTryIt = () => {
  const on = document.documentElement.dataset.tryIt === 'on';
  if (on && !isExperimentMode) enterExperimentMode();
  if (!on && isExperimentMode) resetToExample();
};
new MutationObserver(followTryIt).observe(document.documentElement, { attributes: true, attributeFilter: ['data-try-it'] });
showCode();
${CODE_SAMPLES_SCRIPT}

// ── Click-to-highlight (ported from spike's visualize-graph-html.js) ──────────
// Clicking a node dims unconnected nodes/edges, highlights connected ones,
// adds a selection ring, and scrolls to the corresponding row in the bottom panel.
function resetHighlight(svg) {
  svg.querySelectorAll('.sg-node').forEach(n => {
    n.style.opacity = '';
    const ring = n.querySelector('.sg-selected-ring');
    if (ring) ring.remove();
  });
  svg.querySelectorAll('.sg-edge').forEach(l => {
    l.style.opacity = ''; l.setAttribute('stroke', '#6b7280'); l.setAttribute('stroke-width', '1.5');
  });
  svg._activeNode = null;
  closeDetail();
}

document.addEventListener('click', function (e) {
  const nodeEl = e.target.closest('.sg-node');
  const svg = e.target.closest('svg');
  if (!svg) return;
  const allNodes = svg.querySelectorAll('.sg-node');
  const allEdges = svg.querySelectorAll('.sg-edge');
  if (!nodeEl || !svg.contains(nodeEl)) { resetHighlight(svg); return; }
  const node = nodeEl.dataset.node;
  if (svg._activeNode === node) { resetHighlight(svg); return; }

  svg.querySelectorAll('.sg-selected-ring').forEach(r => r.remove());
  svg._activeNode = node;

  // Build transitive connected set via two separate passes:
  // upstream (toward inputs) and downstream (toward outputs).
  // Mixing directions in one BFS causes household's descendants to fan out incorrectly.
  const upstream = new Set([node]);
  const upQueue = [node];
  while (upQueue.length) {
    const cur = upQueue.shift();
    allEdges.forEach(l => {
      if (l.dataset.to === cur && !upstream.has(l.dataset.from)) { upstream.add(l.dataset.from); upQueue.push(l.dataset.from); }
    });
  }
  const downstream = new Set([node]);
  const downQueue = [node];
  while (downQueue.length) {
    const cur = downQueue.shift();
    allEdges.forEach(l => {
      if (l.dataset.from === cur && !downstream.has(l.dataset.to)) { downstream.add(l.dataset.to); downQueue.push(l.dataset.to); }
    });
  }
  const connected = new Set([...upstream, ...downstream]);

  allNodes.forEach(n => {
    const isActive = n.dataset.node === node;
    n.style.opacity = connected.has(n.dataset.node) ? '1' : '0.15';
    if (isActive) {
      const rect = n.querySelector('rect');
      if (rect) {
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        ring.setAttribute('x', parseFloat(rect.getAttribute('x')) - 3);
        ring.setAttribute('y', parseFloat(rect.getAttribute('y')) - 3);
        ring.setAttribute('width', parseFloat(rect.getAttribute('width')) + 6);
        ring.setAttribute('height', parseFloat(rect.getAttribute('height')) + 6);
        ring.setAttribute('rx', parseFloat(rect.getAttribute('rx') || 0) + 2);
        ring.setAttribute('fill', 'none');
        ring.setAttribute('stroke', 'var(--color-primary)');
        ring.setAttribute('stroke-width', '2.5');
        ring.setAttribute('stroke-dasharray', '4 2');
        ring.classList.add('sg-selected-ring');
        n.insertBefore(ring, n.firstChild);
      }
    }
  });
  allEdges.forEach(l => {
    const hit = connected.has(l.dataset.from) && connected.has(l.dataset.to);
    l.style.opacity = hit ? '1' : '0.1';
    l.setAttribute('stroke', hit ? 'var(--color-primary)' : '#6b7280');
    l.setAttribute('stroke-width', hit ? '2.5' : '1.5');
  });
  showDetail(node);
});

function closeDetail() {
  document.getElementById('detail-strip').style.display = 'none';
  activeNode = null;
}

// ── Annotation field rendering ────────────────────────────────────────────────
const ANN_LABEL_STYLE = 'font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:4px;';

// A registry entry declares only description; everything else it carries is
// type-specific. Showing the description plus whatever else is there keeps the
// tooltip useful without the renderer knowing any registry type or field name.
function registryTooltip(entry, id) {
  if (!entry) return id;
  const extras = Object.entries(entry)
    .filter(([k]) => k !== 'description' && k !== 'deprecated')
    .map(([k, v]) => k + ': ' + (Array.isArray(v) ? v.join(', ') : v));
  return [entry.description, ...extras].filter(Boolean).join('\\n');
}

function renderAnnotFields(annot) {
  let html = '';
  for (const [key, val] of Object.entries(annot)) {
    const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
    html += '<div style="' + ANN_LABEL_STYLE + '">' + escHtml(label) + '</div>';
    if (REGISTRY_FIELDS.has(key) && Array.isArray(val)) {
      html += '<div style="margin-bottom:10px;">' + val.map(id => {
        const href = REGISTRY_ENTRY_HREFS[key]?.[id] ?? '';
        // Registry entries render the same way whatever their type: the ID is
        // the name, and the tooltip is the description followed by whatever
        // other fields the entry happens to carry. Naming a type or a field
        // here would put domain knowledge back into the tooling.
        return '<a href="' + escHtml(href) + '" title="' + escHtml(registryTooltip(REGISTRIES[key]?.[id], id)) +
               '" class="ann-chip">' + escHtml(id) + '</a>';
      }).join('') + '</div>';
    } else if (Array.isArray(val) && val.length === 1) {
      html += '<div style="font-size:var(--text-xs);color:#374151;margin-bottom:10px;">' + escHtml(String(val[0]).trim()) + '</div>';
    } else if (Array.isArray(val)) {
      html += '<ol style="margin:0 0 10px;padding-left:16px;">' + val.map(item =>
        '<li style="font-size:var(--text-xs);color:#374151;margin-bottom:6px;line-height:1.5;">' + escHtml(String(item).trim()) + '</li>'
      ).join('') + '</ol>';
    } else if (typeof val === 'string') {
      html += '<div style="font-size:var(--text-xs);color:#374151;margin-bottom:10px;">' + escHtml(val.trim()) + '</div>';
    }
  }
  return html;
}

// ── Detail strip ──────────────────────────────────────────────────────────────
// Full-width strip between graph and columns. Shows on node click, hides on
// close button or clicking empty graph area.
let lastNodes = null; // plain { factName: { type, state, value, ... } } map
let activeNode = null;

function showDetail(nodeName) {
  activeNode = nodeName;
  const strip = document.getElementById('detail-strip');
  const panel = document.getElementById('detail-strip-content');
  const outputSet = new Set(GRAPH.outputs);
  const fact = GRAPH.facts[nodeName];
  const annot = ANNOTATIONS[nodeName];
  const isInput = !fact;
  const isOutput = outputSet.has(nodeName);
  const isIntermediate = !isInput && !isOutput;
  const role = isInput ? 'Input' : isOutput ? 'Output' : 'Intermediate fact';
  const roleColor = isInput ? 'var(--color-accent-cool)' : isOutput ? 'var(--color-primary)' : '#E65100';

  let html = '<div style="font-size:var(--code);font-weight:700;color:#111827;margin-bottom:3px;font-family:var(--font-mono)">' + escHtml(nodeName) + '</div>';
  html += '<div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:' + roleColor + ';margin-bottom:10px;">' + role + '</div>';

  // Current value — only for intermediate facts (outputs shown in panel, inputs have no computed value)
  if (isIntermediate && lastNodes) {
    const node = lastNodes[nodeName];
    if (node && (node.state === 'complete' || node.state === 'placeholder')) {
      const stateLabel = node.state === 'placeholder' ? ' <span style="font-size:var(--text-xs);font-weight:600;color:#92400e;background:#fef3c7;padding:1px 4px;border-radius:2px;margin-left:4px;">placeholder</span>' : '';
      html += '<div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:4px;">Current value' + stateLabel + '</div>';
      html += '<code style="display:block;font-size:var(--code-sm);padding:6px 8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:3px;word-break:break-all;margin-bottom:10px;font-family:var(--font-mono);color:#166534;">' + escHtml(JSON.stringify(node.value)) + '</code>';
    } else if (node?.state === 'error') {
      html += '<div style="font-size:var(--text-xs);color:#991b1b;margin-bottom:10px;font-style:italic;">Error: ' + escHtml(node.message) + '</div>';
    } else if (node?.state === 'missing') {
      html += '<div style="font-size:var(--text-xs);color:#9ca3af;margin-bottom:10px;font-style:italic;">Missing inputs: ' + escHtml((node.missing ?? []).join(', ')) + '</div>';
    }
  }

  if (isInput) {
    const paths = Object.entries(GRAPH.inputs).filter(([p]) => p.slice(2).split('.')[0] === nodeName);
    html += '<div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:4px;">Paths</div>';
    html += '<ul style="margin:0 0 10px;padding-left:14px;">' + paths.map(([p, def]) =>
      '<li style="font-size:var(--code-sm);font-family:var(--font-mono);color:#374151;margin-bottom:3px;">' + escHtml(p) +
      (def?.type ? ' <span style="color:#9ca3af;">(' + escHtml(def.type) + ')</span>' : '') +
      (def?.description ? '<br><span style="font-size:var(--text-xs);color:#9ca3af;">' + escHtml(def.description) + '</span>' : '') +
      '</li>'
    ).join('') + '</ul>';
  }

  if (fact?.description) {
    html += '<div style="font-size:var(--text-xs);color:#374151;margin-bottom:10px;">' + escHtml(fact.description.trim()) + '</div>';
  }

  if (fact?.expression) {
    html += '<div style="font-size:var(--text-xs);font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9ca3af;margin-bottom:4px;">Expression</div>';
    html += '<code style="display:block;font-size:var(--code-sm);padding:6px 8px;background:#f3f4f6;border-radius:3px;word-break:break-all;margin-bottom:10px;font-family:var(--font-mono);">' + escHtml(fact.expression) + '</code>';
  }

  if (annot) {
    html += renderAnnotFields(annot);
  }

  panel.innerHTML = html;
  strip.style.display = '';
}

// Apply ruleset input schema defaults for any namespace absent from userInputs.
// Returns { scope, defaultedNamespaces } for use with window.RulesEngine.evaluate(GRAPH, scope).
function applyDefaults(userInputs) {
  const scope = Object.assign({}, userInputs);
  const defaultedNamespaces = new Set();
  for (const [ns, schema] of Object.entries(RULESET_INPUTS)) {
    if (userInputs[ns] !== undefined) continue;
    if (schema.type !== 'object') continue;
    const defaults = {};
    for (const [prop, propSchema] of Object.entries(schema.properties ?? {})) {
      if (propSchema.default !== undefined) defaults[prop] = propSchema.default;
    }
    if (Object.keys(defaults).length > 0) {
      scope[ns] = defaults;
      defaultedNamespaces.add(ns);
    }
  }
  return { scope, defaultedNamespaces };
}

// Walk the dependency graph to find facts that transitively depend on any
// defaulted namespace and promote them from complete → placeholder.
function reclassifyPlaceholders(nodes, defaultedNamespaces) {
  if (!defaultedNamespaces.size) return nodes;
  const deps = GRAPH.dependencies;

  function touchesDefault(factName, visited = new Set()) {
    if (visited.has(factName)) return false;
    visited.add(factName);
    for (const dep of (deps[factName] ?? [])) {
      if (dep.startsWith('$.')) {
        if (defaultedNamespaces.has(dep.slice(2).split('.')[0])) return true;
      } else if (touchesDefault(dep, visited)) {
        return true;
      }
    }
    return false;
  }

  const result = Object.assign({}, nodes);
  for (const name of Object.keys(result)) {
    if (result[name].state === 'complete' && touchesDefault(name)) {
      result[name] = Object.assign({}, result[name], { state: 'placeholder' });
    }
  }
  return result;
}

// Render output facts into the results panel.
// prevNodes (optional): previous eval result — rows whose value changed get a flash highlight.
function renderOutputs(nodes, prevNodes) {
  const el = document.getElementById('eval-results-body');
  if (!nodes) { el.textContent = 'Evaluating\u2026'; el.style.color = '#9ca3af'; return; }
  const outputEntries = GRAPH.outputs.map(name => [name, nodes[name]]).filter(([, node]) => node);
  if (!outputEntries.length) { el.textContent = 'No outputs.'; el.style.color = '#9ca3af'; return; }
  const rows = outputEntries.map(([name, node]) => {
    const stateColor = node.state === 'complete' ? '#111827' : node.state === 'placeholder' ? '#92400e' : node.state === 'error' ? '#991b1b' : '#9ca3af';
    const indicator  = node.state === 'complete' ? '\u25cf' : node.state === 'placeholder' ? '\u25d0' : node.state === 'error' ? '\u2715' : '\u25cb';
    const valueStr   = node.state === 'error' ? node.message : node.state === 'missing' ? 'missing' : JSON.stringify(node.value);
    return '<div data-name="' + escHtml(name) + '" style="padding:4px 0;border-bottom:1px solid #f3f4f6;">'
      + '<div style="color:#374151;margin-bottom:1px;">' + escHtml(name) + '</div>'
      + '<div style="color:' + stateColor + ';word-break:break-word;">' + indicator + ' ' + escHtml(valueStr) + '</div>'
      + '</div>';
  });
  el.innerHTML = rows.join('');
  el.style.color = '#111827';

  // Flash rows whose value changed since the previous eval
  if (prevNodes) {
    for (const [name, node] of outputEntries) {
      const prev = prevNodes[name];
      if (!prev || prev.state !== node.state || JSON.stringify(prev.value) !== JSON.stringify(node.value)) {
        const row = el.querySelector('[data-name="' + name + '"]');
        if (row) flashHighlight(row);
      }
    }
  }
}

function flashHighlight(el, color = '#fef9c3') {
  el.style.transition = 'none';
  el.style.background = color;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transition = 'background 1.5s ease-out';
    el.style.background = '';
  }));
}

function runEval() {
  if (!window.RulesEngine) return;
  const errEl = document.getElementById('eval-errors');
  const inputVal = (document.getElementById('eval-inputs')?.value ?? '').trim();
  if (!inputVal) return;
  let userInputs;
  try { userInputs = JSON.parse(inputVal); } catch (e) {
    errEl.textContent = 'Invalid JSON: ' + e.message;
    errEl.style.display = 'block';
    return;
  }
  try {
    const { scope, defaultedNamespaces } = applyDefaults(userInputs);
    const nodes = window.RulesEngine.evaluate(GRAPH, scope);
    const prevNodes = lastNodes;
    lastNodes = reclassifyPlaceholders(nodes, defaultedNamespaces);
    errEl.style.display = 'none';
    renderOutputs(lastNodes, prevNodes);
    if (activeNode) showDetail(activeNode);
  } catch (e) {
    errEl.textContent = e.message;
    errEl.style.display = 'block';
  }
}

function escHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

runEval();

// ── Zoom and pan ──────────────────────────────────────────────────────────────
// The graph fills a fixed-height viewport, and the viewBox is the camera: wheel
// zooms about the cursor, drag moves, + and − zoom about the middle, Fit shows
// everything. The view keeps the viewport's aspect ratio, so nothing letterboxes,
// and it opens at actual size when fitting the whole graph would shrink it past
// reading. A drag doesn't select the node it ends on.
(function () {
  const viewport = document.querySelector('.graph-viewport');
  const svg = viewport && viewport.querySelector('svg');
  if (!svg) return;
  let W = Number(svg.dataset.graphWidth), H = Number(svg.dataset.graphHeight);
  const aspect = () => viewport.clientWidth / viewport.clientHeight;
  // Never wider than the graph needs to fit, or narrower than actual size: a small
  // graph shows at its own size, in the middle.
  const fitWidth = () => Math.max(W, H * aspect(), viewport.clientWidth);
  const MIN_WIDTH = 200;
  let view;

  function clamp() {
    // Never zoomed in past MIN_WIDTH or out past a little more than everything,
    // and never moved so far that the graph leaves the viewport.
    view.w = Math.min(Math.max(view.w, MIN_WIDTH), fitWidth() * 1.25);
    view.h = view.w / aspect();
    const minX = Math.min(0, W - view.w) - view.w / 2, maxX = Math.max(0, W - view.w) + view.w / 2;
    const minY = Math.min(0, H - view.h) - view.h / 2, maxY = Math.max(0, H - view.h) + view.h / 2;
    view.x = Math.min(Math.max(view.x, minX), maxX);
    view.y = Math.min(Math.max(view.y, minY), maxY);
    svg.setAttribute('viewBox', [view.x, view.y, view.w, view.h].join(' '));
  }
  function fit() {
    const w = fitWidth();
    view = { w, h: w / aspect(), x: (W - w) / 2, y: (H - w / aspect()) / 2 };
    clamp();
  }
  function zoomAbout(gx, gy, factor) {
    const before = view.w;
    view.w *= factor;
    view.h = view.w / aspect();
    const ratio = view.w / before;
    view.x = gx - (gx - view.x) * ratio;
    view.y = gy - (gy - view.y) * ratio;
    clamp();
  }
  const toGraph = (clientX, clientY) => {
    const r = viewport.getBoundingClientRect();
    return [view.x + (clientX - r.left) / r.width * view.w, view.y + (clientY - r.top) / r.height * view.h];
  };

  // Open at actual size, against the left edge where the inputs are and centered
  // top to bottom, when the whole graph would be too small to read; otherwise
  // show all of it.
  function open(width, height) {
    W = width; H = height;
    if (fitWidth() > viewport.clientWidth * 1.6) {
      view = { w: viewport.clientWidth, h: viewport.clientHeight, x: 0, y: (H - viewport.clientHeight) / 2 };
      clamp();
    } else {
      fit();
    }
  }
  open(W, H);
  window.graphViewport = { open };

  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [gx, gy] = toGraph(e.clientX, e.clientY);
    zoomAbout(gx, gy, Math.exp(e.deltaY * 0.0015));
  }, { passive: false });

  viewport.querySelectorAll('.graph-zoom').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.zoom === 'fit') return fit();
      zoomAbout(view.x + view.w / 2, view.y + view.h / 2, button.dataset.zoom === 'in' ? 0.8 : 1.25);
    });
  });

  // Drag to move. The pointer is only captured once it has moved a few pixels,
  // so a click still selects a node; the click that ends a drag is swallowed.
  let drag = null, dragged = false;
  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  });
  viewport.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    if (!drag.moved) { drag.moved = true; viewport.setPointerCapture(e.pointerId); viewport.style.cursor = 'grabbing'; }
    const r = viewport.getBoundingClientRect();
    view.x = drag.vx - dx / r.width * view.w;
    view.y = drag.vy - dy / r.height * view.h;
    clamp();
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    dragged = drag.moved;
    if (drag.moved) viewport.releasePointerCapture(e.pointerId);
    viewport.style.cursor = 'grab';
    drag = null;
  };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  viewport.addEventListener('click', (e) => {
    if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; }
  }, true);

  // Keep what's in view centered when the viewport changes width.
  window.addEventListener('resize', () => {
    const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
    view.h = view.w / aspect();
    view.x = cx - view.w / 2;
    view.y = cy - view.h / 2;
    clamp();
  });
})();

// ── One output on its own ─────────────────────────────────────────────────────
// Past a few dozen facts the whole graph is too much to follow, but each output's
// own graph — the output and everything it transitively reads — stays small. The
// picker lays that subset out with the same function the build used, moves the
// nodes there and hides the rest, so clicking, highlighting and the detail panel
// work as they do on the whole graph. The menu's links pick it: #all-facts, or
// #output-{name}.
(function () {
  const svg = document.querySelector('.graph-viewport svg');
  if (!svg || !window.graphViewport) return;
  const views = Array.from(document.querySelectorAll('#sidebar a.rules-view'));
  const nodes = Array.from(svg.querySelectorAll('.sg-node'));
  const edges = Array.from(svg.querySelectorAll('.sg-edge'));
  const whole = { width: Number(svg.dataset.graphWidth), height: Number(svg.dataset.graphHeight) };
  edges.forEach(e => { e.dataset.d = e.getAttribute('d'); });

  function show(output) {
    resetHighlight(svg);
    if (!output) {
      nodes.forEach(g => { g.removeAttribute('transform'); g.style.display = ''; });
      edges.forEach(e => { e.setAttribute('d', e.dataset.d); e.style.display = ''; });
      window.graphViewport.open(whole.width, whole.height);
      return;
    }
    const keep = new Set();
    (function walk(n) {
      if (keep.has(n)) return;
      keep.add(n);
      (GRAPH_LAYOUT.reads[n] || []).forEach(walk);
    })(output);
    const subset = GRAPH_LAYOUT.nodes.filter(n => keep.has(n));
    const layout = graphLayout(subset, GRAPH_LAYOUT.reads, GRAPH_LAYOUT.inputs, GRAPH_LAYOUT.widths);
    nodes.forEach(g => {
      const p = layout.pos[g.dataset.node];
      if (!p) { g.style.display = 'none'; return; }
      g.style.display = '';
      g.setAttribute('transform', 'translate(' + (p.x - Number(g.dataset.x)) + ',' + (p.y - Number(g.dataset.y)) + ')');
    });
    edges.forEach(e => {
      const from = e.dataset.from, to = e.dataset.to;
      if (!layout.pos[from] || !layout.pos[to]) { e.style.display = 'none'; return; }
      e.style.display = '';
      e.setAttribute('d', graphEdgePath(from, to, layout.pos, GRAPH_LAYOUT.widths));
    });
    window.graphViewport.open(layout.width, layout.height);
  }
  // A link can open one output's view: #output-risks.cashIncome.
  function fromHash() {
    const hash = window.location.hash;
    const output = hash.startsWith('#output-') ? decodeURIComponent(hash.slice('#output-'.length)) : '';
    if (output && !GRAPH.outputs.includes(output)) return;
    if (output || hash === '#all-facts') show(output);
    const current = output ? '#output-' + encodeURIComponent(output) : '#all-facts';
    views.forEach(a => a.classList.toggle('nav-active', a.getAttribute('href') === current));
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();

// ── Hash-based fact navigation ─────────────────────────────────────────────
// Navigating to #fact-{factName} simulates a click on that node so the full
// highlight + detail-strip behavior fires, exactly as if the user clicked it.
function activateFactFromHash() {
  const hash = window.location.hash;
  if (!hash.startsWith('#fact-')) return;
  const factName = decodeURIComponent(hash.slice('#fact-'.length));
  const svg = document.querySelector('svg');
  if (!svg) return;
  let nodeEl = null;
  svg.querySelectorAll('.sg-node').forEach(el => {
    if (el.dataset.node === factName) nodeEl = el;
  });
  if (nodeEl) {
    nodeEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    setTimeout(() => {
      document.getElementById('detail-strip')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  }
}
document.addEventListener('DOMContentLoaded', activateFactFromHash);
window.addEventListener('hashchange', activateFactFromHash);
</script>`;

  // A context's page: its tabs say where it is, and end with its counts and endpoint.
  const contextEnd = `${graph.facts ? Object.keys(graph.facts).length : 0} facts · ${graph.outputs?.length ?? 0} outputs · ${Object.keys(graph.inputs ?? {}).length} inputs ${apiLinkHtml}`;
  return shell(rulesetLabel(rulesetName), body, contextEnd, [...(graph.outputs ?? [])].sort());
}

// ── Index page ────────────────────────────────────────────────────────────────

