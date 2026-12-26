#!/usr/bin/env node
/**
 * Data Dictionary build
 *
 * Generates a static data dictionary, a page for each domain, from the build:
 *   - each domain's OpenAPI documents: its fields and their types, written
 *     first to data-dictionaries/{domain}-field-inventory.yaml in the site
 *     (generate-field-inventory.mjs)
 *   - each domain's annotations files ({domain}-annotations.yaml): each
 *     field's annotations, such as policies and dataClassification
 *     (annotations.js)
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, rmSync, mkdirSync } from 'fs';
import { resolve, dirname, sep, join } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { loadAnnotations } from '../annotations.js';
import { findSpecRelativePaths } from '../contract-nav.js';
import { COLORS } from '../lib/theme.js';
import { esc as h, titleCase, titleBand, groupedMenu, annotationRows, ANNOTATION_CSS } from '../lib/html.js';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { PLATFORM } from '../context-map/resolve-config.js';
import { parseDataModel } from '../lib/field-inventory.js';
import { byFieldPath } from '../lib/schemas.js';
import { generateFromDocs as generateFieldInventory } from './generate-field-inventory.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '../../..');

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export async function build({ contentDir, docs, config }) {
const outputDir = resolve(contentDir, 'data-dictionaries');
const { name: projectName } = config;
mkdirSync(outputDir, { recursive: true });

// Clean stale field inventories before regenerating.
readdirSync(outputDir)
  .filter(f => f.endsWith('-field-inventory.yaml'))
  .forEach(f => rmSync(resolve(outputDir, f)));

// Generate field inventories from built OpenAPI specs.
await generateFieldInventory({ docs, outDir: outputDir });

// Clean stale HTML pages.
readdirSync(outputDir).filter(f => f.endsWith('.html')).forEach(f => rmSync(resolve(outputDir, f)));

// ── Policy registry ───────────────────────────────────────────────────────────

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeLoad(filePath) {
  const real = resolve(filePath);
  if (!real.startsWith(PROJECT_ROOT + sep)) {
    throw new Error(`Refusing to read file outside project: ${real}`);
  }
  return yaml.load(readFileSync(real, 'utf8'), { schema: yaml.CORE_SCHEMA });
}

const domainLabel = titleCase;

// ── Annotation matching ───────────────────────────────────────────────────────

function bestMatch(entries, fieldPath) {
  let best = null;
  let bestLen = -1;
  for (const [annPath, ann] of entries) {
    if (fieldPath === annPath || fieldPath.startsWith(annPath + '.') || fieldPath.startsWith(annPath + '[')) {
      if (annPath.length > bestLen) { best = ann; bestLen = annPath.length; }
    }
  }
  return best;
}

function buildAnnotationResolver(mergedSchema, docs = []) {
  const rawAll = mergedSchema ?? {};

  // Expand any schema-relative annotation keys (e.g. "applicationMember.dob")
  // to their spec-relative equivalents (e.g. "application.members[].dob") so
  // they match the field inventory paths produced by generate-field-inventory.
  // A key is looked for in each of the domain's OpenAPI documents: the schema
  // it names can be in any of them.
  const all = {};
  for (const [key, value] of Object.entries(rawAll)) {
    const found = [...new Set(docs.flatMap((doc) => findSpecRelativePaths(doc, key)))];
    const resolvedKeys = found.length > 1 ? found.filter((path) => path !== key) : (found.length ? found : [key]);
    for (const resolved of resolvedKeys) {
      all[resolved] = value;
    }
  }

  function inheritedValue(fieldPath, key) {
    let path = fieldPath;
    while (true) {
      if (all[path]?.[key] !== undefined) return all[path][key];
      const stripped = path.replace(/\.[^.]+$/, '');
      if (stripped === path) return undefined;
      path = stripped;
    }
  }

  return function resolve(fieldPath) {
    const ann            = all[fieldPath] ?? null;
    const policies       = inheritedValue(fieldPath, 'policies');
    const dataClassification = inheritedValue(fieldPath, 'dataClassification');
    const s = (policies || dataClassification)
      ? { policies, dataClassification }
      : null;
    if (!s && !ann) return null;
    return { ...s, ...ann };
  };
}

// ── Type display ──────────────────────────────────────────────────────────────

function displayType(meta) {
  const t = meta?.type;
  if (!t) return null;
  if (Array.isArray(t)) return t.join(' | ');
  if (typeof t === 'string') {
    if (meta?.relationship && t === 'uuid') return `uuid(${meta.relationship})`;
    return t;
  }
  return String(t);
}

// ── HTML rendering ────────────────────────────────────────────────────────────

function badge(text) {
  return `<span class="badge">${h(text.toUpperCase())}</span>`;
}

function renderFieldCard(path, meta, ann, allowedAnnotations, registries = new Map()) {
  const type = displayType(meta);
  const typeBadge = type ? `<span class="type-badge">${h(type)}</span>` : '';
  const relBadge = (meta?.relationship && meta?.type !== 'uuid') ? `<span class="rel-badge">→ ${h(String(meta.relationship))}</span>` : '';

  const show = allowedAnnotations
    ? (field) => allowedAnnotations.includes(field)
    : () => true;
  const annHtml = annotationRows(ann, registries, show);

  let valHtml = '';
  if (meta?.values?.length) {
    valHtml = `<div class="ann-row"><span class="ann-label ann-label--values">Values</span><span class="val-list">${meta.values.map(v => `<code>${h(String(v))}</code>`).join(' ')}</span></div>`;
  }

  let appliesHtml = '';
  if (meta?.appliesWhen) {
    appliesHtml = `<div class="ann-row"><span class="ann-label">Applies when</span><code class="applies-expr">${h(String(meta.appliesWhen))}</code></div>`;
  }

  const bodyHtml = (annHtml || valHtml || appliesHtml)
    ? `<div class="card-body">${appliesHtml}${valHtml}${annHtml}</div>`
    : '';

  // What Export CSV writes for the field: its type, and the values of the
  // annotation fields it exports where the card shows them, separated by
  // semicolons. A titled link, such as a source, is written as its title.
  const csvValue = (field) => {
    const value = show(field) ? ann?.[field] : undefined;
    const values = Array.isArray(value) ? value : (value == null ? [] : [value]);
    return values.map((v) => (v && typeof v === 'object' ? String(v.title ?? '') : String(v))).join(';');
  };

  return `<div class="card content-item" id="field-${h(path)}" data-path="${h(path)}" data-type="${h(type ?? '')}"` +
    ` data-policies="${h(csvValue('policies'))}" data-classification="${h(csvValue('dataClassification'))}">` +
    `<div class="card-header"><code class="field-path">${h(path)}</code>${typeBadge}${relBadge}</div>` +
    bodyHtml +
    `</div>`;
}

// ── CSS (field cards and index — layout comes from lib/layout.js) ─────────────

const FIELD_CSS = `
:root {
  --blue-dark:   ${COLORS.darkBlue};
  --blue-mid:    ${COLORS.midBlue};
  --blue-light:  ${COLORS.lightBlue};
  --sand:        ${COLORS.sandDark};
  --sand-light:  #F5F0ED;
  --lb-light:    ${COLORS.paleBlue};
  --green-dark:  ${COLORS.deepGreen};
  --green-light: ${COLORS.lightGreen};
  --yellow-light:${COLORS.lightYellow};
  --red-dark:    ${COLORS.richRed};
  --red-light:   ${COLORS.lightRed};
}
.csv-btn {
  font-size: var(--text-sm); padding: 0.25rem 0.65rem;
  border: 1px solid ${COLORS.midBlue}; border-radius: 4px;
  background: ${COLORS.white}; color: ${COLORS.darkBlue}; cursor: pointer; white-space: nowrap;
}
.csv-btn:hover { background: ${COLORS.bg}; }
.no-results { padding: 2rem; text-align: center; color: #888; font-style: italic; }
.hidden { display: none !important; }
.dict-section { margin-bottom: 2.5rem; scroll-margin-top: 1rem; }
.section-title {
  font-size: 1rem; font-weight: 700; color: var(--blue-dark);
  border-bottom: 2px solid var(--blue-light);
  padding-bottom: 0.35rem; margin-bottom: 0.75rem;
}
.cards-grid { display: flex; flex-direction: column; gap: 0.5rem; }
.card {
  background: #fff; border: 1px solid var(--sand);
  border-left: 3px solid var(--blue-mid); border-radius: 6px; overflow: hidden;
}
.card.hidden { display: none; }
.card-header { display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.75rem; background: var(--lb-light); }
.field-path { font-size: var(--text-sm); font-weight: 600; color: var(--blue-dark); flex: 1; min-width: 0; overflow-wrap: anywhere; }
.type-badge {
  flex-shrink: 0; font-size: var(--text-xs); font-weight: 600;
  background: var(--blue-light); color: var(--blue-dark);
  border-radius: 4px; padding: 0.1rem 0.4rem; text-transform: uppercase; letter-spacing: 0.03em;
}
.rel-badge {
  flex-shrink: 0; font-size: var(--text-xs); font-weight: 600;
  background: var(--green-light); color: var(--green-dark);
  border-radius: 4px; padding: 0.1rem 0.4rem; letter-spacing: 0.02em;
}
.applies-expr { font-size: var(--text-xs); background: var(--yellow-light); border-radius: 3px; padding: 0.05rem 0.4rem; color: #5a4000; }
.card-body { padding: 0.5rem 0.75rem; display: flex; flex-direction: column; gap: 0.4rem; }
.ann-modeling { font-size: var(--text-xs); color: #555; line-height: 1.5; margin: 0; display: flex; gap: 0.5rem; align-items: baseline; }
.ann-modeling .ann-label { flex-shrink: 0; }
.badge { font-size: var(--text-xs); font-weight: 600; border-radius: 3px; padding: 0.1rem 0.35rem; letter-spacing: 0.03em; background: #e8e8e8; color: #444; }
${ANNOTATION_CSS}
@keyframes field-highlight {
  0%   { background: #fef9c3; border-left-color: #ca8a04; }
  100% { background: #fff;    border-left-color: var(--blue-mid); }
}
.card.field-highlight { animation: field-highlight 1.8s ease-out; }
`;

const INDEX_CSS = `
.index-layout { max-width: 900px; margin: 0 auto; padding: 3rem 2rem; }
.index-header { margin-bottom: 2.5rem; }
.index-header h1 { font-size: 2rem; font-weight: 700; color: ${COLORS.heading}; margin-bottom: 0.5rem; }
.index-sub { color: #555; font-size: var(--text); max-width: 560px; line-height: 1.5; }
.domain-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1rem; }
.domain-card {
  display: block; text-decoration: none; background: #fff;
  border: 1px solid ${COLORS.sandDark}; border-radius: 8px; padding: 1.25rem 1rem;
  cursor: pointer; transition: box-shadow 0.15s, border-color 0.15s;
}
.domain-card:hover { border-color: ${COLORS.midBlue}; box-shadow: 0 2px 8px rgba(86,80,190,0.12); }
.domain-card-title { font-size: 1rem; font-weight: 700; color: ${COLORS.heading}; margin-bottom: 0.3rem; }
.domain-card-meta { font-size: var(--text-xs); color: #888; }
`;

// ── Domain page JS: CSV export ────────────────────────────────────────────────
// Layout.js handles nav filtering and item-level search via .content-item class.

const DOMAIN_JS = `
(function() {
  const hash = window.location.hash;
  if (!hash) return;
  const id = decodeURIComponent(hash.slice(1));
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('field-highlight');
  setTimeout(function() { el.classList.remove('field-highlight'); }, 2000);
})();

// The fields shown, the search's matches when there is one (layout.js hides
// the rest, and sections with none, with style.display), each from the
// values its card carries (renderFieldCard).
function exportCsv() {
  const rows = [['path', 'type', 'policies', 'dataClassification']];
  document.querySelectorAll('.card').forEach(card => {
    if (card.style.display === 'none' || card.closest('.dict-section')?.style.display === 'none') return;
    const d = card.dataset;
    rows.push([d.path ?? '', d.type ?? '', d.policies ?? '', d.classification ?? '']);
  });
  const csv = rows.map(r => r.map(v => JSON.stringify(v)).join(',')).join('\\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = 'data-dictionary.csv';
  a.click();
}
`;

// ── Page builders ─────────────────────────────────────────────────────────────


function buildDomainPage(domain, sections, resolveAnn, allowedAnnotations, registries = new Map()) {
  const label = domainLabel(domain);
  const totalFields = sections.reduce((n, s) => n + s.fields.length, 0);

  const navHtml = sections.map(s => {
    const id = `sec-${s.name}`;
    return `<a href="#${h(id)}" class="nav-link">${h(s.name)} <span class="nav-count">${s.fields.length}</span></a>`;
  }).join('');


  const mainHtml = sections.map(s => {
    const id = `sec-${s.name}`;
    // In the order every field list has (lib/schemas.js).
    const cards = [...s.fields].sort((x, y) => byFieldPath(x.path, y.path)).map(f => renderFieldCard(f.path, f.meta, resolveAnn(f.path), allowedAnnotations, registries)).join('');

    return `<section class="dict-section" id="${h(id)}">
      <h2 class="section-title">${h(s.name)}</h2>
      <div class="cards-grid">${cards}</div>
    </section>`;
  }).join('');

  // A context's page: its tabs say where it is, and end with its count and export.
  const contextEnd = `${totalFields} fields <button class="csv-btn" onclick="exportCsv()">Export CSV</button>`;

  return twoColumnPage({
    title: `${projectName} \u2014 Data Dictionary \u2014 ${h(label)}`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd,
    navHtml,
    mainHtml,
    navWidth: 240,
    navSearch: true,
    extraStyle: FIELD_CSS,
    extraScript: DOMAIN_JS,
  });
}

/**
 * The Data dictionary page: every context's records, one row each with its
 * number of fields, opening its section on the context's page, with a menu
 * of the contexts and their records on the left, as the APIs page lists
 * every API. For finding a field when you don't know its context.
 */
function buildIndexPage(domains) {
  const navHtml = groupedMenu(domains.map(({ domain, sections }) => ({
    label: titleCase(domain), href: `${domain}.html`, items: sections.map((s) => ({ label: s.name, href: `${domain}.html#sec-${s.name}`, count: s.fields.length })),
  })));

  const rows = domains.flatMap(({ domain, sections }) => sections.map((s) => `<tr class="content-item">
      <td><a href="${h(domain)}.html">${h(domainLabel(domain))}</a></td>
      <td><a href="${h(domain)}.html#${h(`sec-${s.name}`)}"><strong>${h(s.name)}</strong></a></td>
      <td style="white-space:nowrap;">${s.fields.length}</td>
    </tr>`)).join('');

  const headerHtml = titleBand({
    title: 'Data dictionary',
    about: `Every record, by domain, for ${domains.length} domains. Each opens its fields in its domain's data dictionary.`,
  });

  return twoColumnPage({
    title: `${projectName} \u2014 Data dictionary`,
    breadcrumbs: [],
    headerHtml,
    navHtml,
    mainHtml: `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;"><table>
      <thead><tr><th>Domain</th><th>Record</th><th>Fields</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`,
    navWidth: 240,
    navSearch: true,
    extraStyle: `${CONTENT_STYLE}\n    #content { font-size: var(--text); line-height: 1.5; }`,
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────

function main() {
  const allowedAnnotations = config.annotations ?? null;

  const dataModelFiles = readdirSync(outputDir)
    .filter(f => f.endsWith('-field-inventory.yaml'))
    .sort();

  if (dataModelFiles.length === 0) {
    console.warn('No data model YAML files found in output/ — run the data model generator first.');
    return;
  }

  const fileMap = new Map(docs.map((doc) => [doc.path, doc]));

  // Each domain's OpenAPI documents, its own API's main one first: not an
  // adapter, declaring no API within the domain, first by path — the one whose
  // version the domain shows, as its API reference page does.
  const openApiByDomain = new Map();
  const rank = (doc) => (doc.adapter ? 2 : doc.api ? 1 : 0);
  for (const doc of fileMap.values()) {
    if (doc.type !== 'openapi' || !doc.domain) continue;
    if (!openApiByDomain.has(doc.domain)) openApiByDomain.set(doc.domain, []);
    openApiByDomain.get(doc.domain).push(doc);
  }
  for (const docs of openApiByDomain.values()) {
    docs.sort((a, b) => rank(a) - rank(b) || String(a.relativePath).localeCompare(String(b.relativePath)));
  }

  const domains = [];

  for (const dmFile of dataModelFiles) {
    const domain = dmFile.replace('-field-inventory.yaml', '');
    const dataModelPath = resolve(outputDir, dmFile);

    console.error(`  Processing ${domain}...`);

    let ann = { schema: {}, registries: new Map() };
    try { ann = loadAnnotations(domain, fileMap); } catch { /* run without annotations if missing */ }
    const domainSpecs = openApiByDomain.get(domain) ?? [];
    const resolveAnn = buildAnnotationResolver(ann.schema, domainSpecs);
    const sections = parseDataModel(dataModelPath);
    const { registries } = ann;

    const version = domainSpecs[0]?.content?.info?.version ?? null;

    domains.push({ domain, sections, version, resolveAnn, allowedAnnotations, registries });
  }

  for (const legacy of ['data-explorer.html', 'data-dictionary.html']) {
    const legacyPath = resolve(outputDir, legacy);
    if (existsSync(legacyPath)) {
      rmSync(legacyPath);
      console.error(`  Removed legacy ${legacy}`);
    }
  }

  for (const d of domains) {
    const pageHtml = buildDomainPage(d.domain, d.sections, d.resolveAnn, d.allowedAnnotations, d.registries);
    writeFileSync(resolve(outputDir, `${d.domain}.html`), pageHtml, 'utf8');
    console.error(`  Written: ${d.domain}.html`);
  }
  // A site with one context has no index across contexts: its Data
  // dictionary tab is the list, as for the APIs page. The platform, the
  // framework's domain in every set, isn't counted.
  if (domains.filter((d) => d.domain !== PLATFORM).length > 1) {
    writeFileSync(resolve(outputDir, 'index.html'), buildIndexPage(domains), 'utf8');
    console.error('  Written: index.html');
  }

  console.error(`  ✓ Generated data dictionary (${domains.length} domain${domains.length === 1 ? '' : 's'})`);
}

main();
} // end build()
