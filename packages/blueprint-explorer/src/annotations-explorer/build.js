/**
 * annotations-explorer/build.js
 *
 * Generates the registries and each context's annotations:
 *   index.html          — the registries, such as policies and patterns
 *   {domain}-{type}.html — a registry's entries, each with where it's cited;
 *                         {domain}-{type}, since a registry is a domain's list
 *                         and two domains can each have one of a type
 *   {domain}.html       — a context's Annotations tab: each field, operation,
 *                         event and fact it annotates, with all of its annotations
 */

import { readdirSync, writeFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { twoColumnPage, CONTENT_STYLE } from '../lib/layout.js';
import { esc, usageChip, dataDictFieldHref, stateMachineDocsHref, rulesDocsHref, eventCatalogHref, annotationRows, ANNOTATION_CSS, navGroups } from '../lib/html.js';
import { loadAnnotations } from '../annotations.js';
import { COLORS } from '../lib/theme.js';

// ── Registry loading ───────────────────────────────────────────────────────────

/**
 * Returns: Map<`${domain}/${type}`, { entries: Map<id, entryData>, domain: string, type: string }>
 */
function loadRegistries(docs) {
  const registries = new Map();

  for (const file of docs.filter((d) => d.type === 'registry')) {
    const doc = file.content;
    if (!doc || typeof doc !== 'object') continue;

    const domain = file.domain;
    const type = doc.type;
    if (!type || !domain || typeof doc.entries !== 'object') continue;
    const key = `${domain}/${type}`;
    if (!registries.has(key)) registries.set(key, { entries: new Map(), domain, type });
    for (const [id, entry] of Object.entries(doc.entries ?? {})) {
      registries.get(key).entries.set(id, entry ?? {});
    }
  }

  return registries;
}

// ── Annotation scanning ────────────────────────────────────────────────────────

/** The sections a context's merged annotations have (loadAnnotations). */
const SECTIONS = ['schema', 'operations', 'events', 'facts'];

/**
 * Each context's annotations, merged (loadAnnotations), by domain.
 *
 * Returns: Map<domain, { schema, operations, events, facts, registries }>
 */
function loadByDomain(docs) {
  const fileMap = new Map(docs.map((doc) => [doc.path, doc]));
  const domains = [...new Set(docs.filter((d) => d.type === 'annotations' && d.domain).map((d) => d.domain))].sort();
  return new Map(domains.map((domain) => [domain, loadAnnotations(domain, fileMap)]));
}

/**
 * Keyed by the annotation field, or for a field citing a registry, by that
 * registry's `domain/type`.
 *
 * Returns: Map<type, {
 *   isArray: boolean,
 *   data:
 *     isArray=true  → Map<entryId, Map<domain, Array<{section, key}>>>
 *     isArray=false → Map<domain, Array<{section, key, value}>>
 * }>
 */
function scanAnnotations(byDomain) {
  const byType = new Map();

  function recordArray(type, entryId, domain, section, key) {
    if (!byType.has(type)) byType.set(type, { isArray: true, data: new Map() });
    const { data } = byType.get(type);
    if (!data.has(entryId)) data.set(entryId, new Map());
    const domainMap = data.get(entryId);
    if (!domainMap.has(domain)) domainMap.set(domain, []);
    domainMap.get(domain).push({ section, key });
  }

  function recordString(type, domain, section, key, value) {
    if (!byType.has(type)) byType.set(type, { isArray: false, data: new Map() });
    const { data } = byType.get(type);
    if (!data.has(domain)) data.set(domain, []);
    data.get(domain).push({ section, key, value });
  }

  for (const [domain, ann] of byDomain) {
    const registryOf = (field) => (ann.registries.has(field) ? `${ann.registries.get(field)}/${field}` : field);
    for (const section of SECTIONS) {
      for (const [key, entry] of Object.entries(ann[section])) {
        if (!entry || typeof entry !== 'object') continue;
        for (const [fieldName, fieldValue] of Object.entries(entry)) {
          if (Array.isArray(fieldValue)) {
            for (const item of fieldValue) {
              if (typeof item === 'string') recordArray(registryOf(fieldName), item, domain, section, key);
            }
          } else if (typeof fieldValue === 'string') {
            recordString(fieldName, domain, section, key, fieldValue);
          }
        }
      }
    }
  }

  return byType;
}

/**
 * What each domain's generated TypeScript client exports as `Annotations`:
 * its annotations merged, section by section. The page runs its client calls on this.
 */
const clientAnnotations = (byDomain) =>
  Object.fromEntries([...byDomain].map(([domain, ann]) => [domain, Object.fromEntries(SECTIONS.map((s) => [s, ann[s]]))]));

// ── The client call beside each entry ──────────────────────────────────────────

const CLIENT_STYLE = `
  .ann-card { border-radius: 6px; margin-bottom: 0.4rem; background: #fff; }
  .ann-summary { display: flex; align-items: center; gap: 0.5rem; padding: 0.55rem 1rem; cursor: pointer; list-style: none; }
  .ann-summary::-webkit-details-marker { display: none; }
  .ann-summary::before { content: '\\25B8'; font-size: 10px; color: #888; }
  details[open] > .ann-summary::before { content: '\\25BE'; }
  details[open] > .ann-summary { border-bottom: 1px solid #eee; }
  .ann-entry { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 0.75rem 1rem 0.9rem; }
  @media (min-width: 1100px) { .ann-entry { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
  .ann-side { min-width: 0; font-size: 12px; }
  .ann-side .row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font: 600 12px monospace; color: #333; }
  .ann-side select { font: 12px monospace; padding: 3px 6px; border: 1px solid #c7c4ea; border-radius: 4px; background: #fff; }
  .try-code { border: 1px solid #e3e1f5; border-radius: 4px; overflow: hidden; }
  .try-code .tabs { display: flex; align-items: center; gap: 2px; padding: 4px 6px; background: #f6f5fd; border-bottom: 1px solid #e3e1f5; font-size: 11px; }
  .try-code .tabs .tab { font: 600 11px sans-serif; padding: 3px 10px; border-radius: 3px; background: #2B1A78; color: #fff; }
  .try-code .tabs .target { margin-left: auto; color: #777; font: 11px monospace; }
  .try-code .tabs button.copy { margin-left: 8px; font: 600 11px sans-serif; padding: 3px 10px; border: 1px solid #c7c4ea; border-radius: 3px; background: #fff; color: #555; cursor: pointer; }
  .try-code pre { margin: 0; padding: 10px 12px; background: #1e1b3a; color: #e6e4f5; font: 11.5px/1.5 monospace; overflow: auto; white-space: pre; }
  .try-code .foot { display: flex; justify-content: flex-end; padding: 6px 8px; background: #1e1b3a; border-top: 1px solid #2f2a5c; }
  .try-code .run { font: 600 12px sans-serif; padding: 4px 16px; border-radius: 4px; border: 0; background: #fff; color: #2B1A78; cursor: pointer; }
  .ann-result { margin-top: 8px; }
  .ann-result .label { font: 600 12px monospace; border-bottom: 2px solid ${COLORS.deepGreen ?? '#15803d'}; display: inline-block; padding: 2px 8px; }
  .ann-result .note { color: #15803d; font-weight: 700; margin: 6px 0 0; }
  .ann-result pre { margin: 6px 0 0; padding: 8px 10px; background: #fff; border: 1px solid #eee; border-radius: 4px; max-height: 22rem; overflow: auto; white-space: pre-wrap; font-size: 11px; }
`;

// Runs in the page: writes each entry's client call for the chosen domain,
// and Run works out what that call returns from the same merged annotations.
const CLIENT_SCRIPT = `
(() => {
  const data = JSON.parse(document.getElementById('client-annotations').textContent);
  const namespaceOf = (domain) => domain.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const prop = (name) => (/^[A-Za-z_$][\\w$]*$/.test(name) ? '.' + name : "['" + name + "']");
  const has = (entry, type, id) => Array.isArray(entry && entry[type]) && entry[type].includes(id);

  // The fields that carry an entry, and the call that finds them.
  const findCall = (type, id, domain) => {
    const all = data[domain] || {};
    const sections = Object.keys(all).filter((s) => Object.values(all[s]).some((e) => has(e, type, id)));
    const at = namespaceOf(domain) + '.Annotations';
    const found = sections.flatMap((s) => Object.entries(all[s]).filter(([, e]) => has(e, type, id)).map(([key]) => [s, key]));
    const code = sections.length === 1
      ? ['// The ' + sections[0] + ' entries marked ' + id,
         'const found = Object.entries(' + at + prop(sections[0]) + ')',
         '  .filter(([, a]) => a' + prop(type) + "?.includes('" + id + "'))",
         '  .map(([key]) => key);']
      : ['// Everything marked ' + id + ', as section.key',
         'const found = Object.entries(' + at + ').flatMap(([section, entries]) =>',
         '  Object.entries(entries)',
         '    .filter(([, a]) => a' + prop(type) + "?.includes('" + id + "'))",
         "    .map(([key]) => section + '.' + key));"];
    const value = sections.length === 1 ? found.map(([, key]) => key) : found.map(([s, key]) => s + '.' + key);
    return { code, value, first: found[0] };
  };

  // The call that reads everything annotated on one key, or one of its annotations.
  const lookupCall = (domain, section, key, field) => {
    const at = namespaceOf(domain) + '.Annotations' + prop(section) + "['" + key + "']";
    const entry = ((data[domain] || {})[section] || {})[key];
    return field
      ? { code: ['const ' + field + ' = ' + at + prop(field) + ';'], value: entry ? entry[field] : undefined }
      : { code: ['// Everything annotated on one of them', 'const annotations = ' + at + ';'], value: entry };
  };

  // An entry opens when the address or the sidebar goes to it, as an
  // operation does on the API pages.
  const openTarget = () => {
    const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    const details = target && target.querySelector(':scope > details');
    if (details && !details.open) details.open = true;
  };
  addEventListener('hashchange', openTarget);
  openTarget();
  document.addEventListener('click', (event) => {
    const link = event.target.closest('#sidebar a.nav-link[href^="#"]');
    const target = link && document.getElementById(decodeURIComponent(link.getAttribute('href').slice(1)));
    const details = target && target.querySelector(':scope > details');
    if (!details) return;
    event.preventDefault();
    details.open = true;
    target.scrollIntoView({ block: 'start' });
  });

  for (const side of document.querySelectorAll('.ann-side')) {
    const { type, id, section, key, field } = side.dataset;
    const domains = JSON.parse(side.dataset.domains);
    const row = document.createElement('div');
    row.className = 'row';
    const pick = document.createElement('select');
    for (const d of domains) pick.append(Object.assign(document.createElement('option'), { value: d, textContent: d }));
    row.append('Domain', pick);
    if (domains.length < 2) pick.disabled = true;
    const block = document.createElement('div');
    block.className = 'try-code';
    block.innerHTML = '<div class="tabs"><span class="tab">TypeScript (local)</span><span class="target">runs in your code</span><button type="button" class="copy">Copy</button></div><pre></pre><div class="foot"><button type="button" class="run">Run</button></div>';
    const result = document.createElement('div');
    result.className = 'ann-result';
    side.append(row, block, result);
    const pre = block.querySelector('pre');
    let value;
    const draw = () => {
      const domain = pick.value;
      const head = ["import { " + namespaceOf(domain) + " } from './generated'; // where you generated the client", ''];
      let lines;
      if (key) {
        const read = lookupCall(domain, section, key, field);
        lines = read.code;
        value = read.value;
      } else {
        const find = findCall(type, id, domain);
        const read = find.first ? lookupCall(domain, find.first[0], find.first[1]) : null;
        lines = [...find.code, ...(read ? ['', ...read.code] : [])];
        value = read ? { found: find.value, annotations: read.value } : { found: find.value };
      }
      pre.textContent = [...head, ...lines].join('\\n');
      result.replaceChildren();
    };
    pick.onchange = draw;
    block.querySelector('.copy').onclick = async (event) => {
      try { await navigator.clipboard.writeText(pre.textContent); event.target.textContent = 'Copied'; } catch { event.target.textContent = 'Select and copy'; }
      setTimeout(() => { event.target.textContent = 'Copy'; }, 1500);
    };
    block.querySelector('.run').onclick = () => {
      result.innerHTML = '<span class="label">local</span><p class="note">Worked out in the page from the annotations the client is built from. Nothing was sent to a server.</p><pre></pre>';
      result.querySelector('pre').textContent = JSON.stringify(value, null, 2);
    };
    draw();
  }
})();
`;

const clientDataTag = (clientData) =>
  `<script type="application/json" id="client-annotations">${JSON.stringify(clientData).replace(/</g, '\\u003c')}</script>`;

// ── Helpers ────────────────────────────────────────────────────────────────────

function slugify(str) {
  return str.replace(/[^a-z0-9]/gi, '-').toLowerCase();
}

function entryAnchor(id) {
  return `entry--${slugify(id)}`;
}

function buildUsageHref(section, key, domain) {
  switch (section) {
    case 'schema':
      return dataDictFieldHref(domain, key);
    case 'operations': {
      // Keyed object.action: application.submit.
      const dot = key.indexOf('.');
      if (dot < 0) return null;
      return stateMachineDocsHref(domain, key.slice(0, dot), key.slice(dot + 1));
    }
    case 'events':
      return eventCatalogHref(key);
    case 'facts': {
      const dot = key.indexOf('.');
      if (dot < 0) return null;
      const rulesetName = key.slice(0, dot);
      const factName = key.slice(dot + 1);
      return rulesDocsHref(domain, rulesetName, factName);
    }
    default:
      return null;
  }
}

// ── Registries page ────────────────────────────────────────────────────────────

/** How many entries a registry has, and how many times they're used. */
function registryCounts(registry, data) {
  const usageCount = [...data.values()].reduce((n, domainMap) =>
    n + [...domainMap.values()].reduce((m, locs) => m + locs.length, 0), 0);
  return { entryCount: registry.entries.size, usageCount };
}

/**
 * The Registries page: the registries the contracts declare, which their
 * annotations cite across contexts, one row each, with a menu of them. A
 * context's own field annotations are on its Annotations tab.
 */
function generateIndexHtml(annotationTypes, registries, outputDir, projectName) {
  const rows = [...annotationTypes].filter(([type]) => registries.has(type)).sort(([a], [b]) => a.localeCompare(b)).map(([type, { data }]) => {
    const registry = registries.get(type);
    return { slug: slugify(type), label: registry.type ?? type, domain: registry.domain, ...registryCounts(registry, data) };
  });
  if (!rows.length) return;

  const navHtml = `<div class="nav-section"><div class="nav-section-label">Registries</div>
      ${rows.map((r) => `<a class="nav-link" href="${esc(r.slug)}.html">${esc(r.label)}</a>`).join('\n      ')}</div>`;
  const tableRows = rows.map((r) => `<tr>
      <td><a href="${esc(r.slug)}.html"><code>${esc(r.label)}</code></a></td>
      <td>${esc(r.domain ?? '')}</td>
      <td>${r.entryCount} entr${r.entryCount === 1 ? 'y' : 'ies'}</td>
      <td>${r.usageCount} usage${r.usageCount === 1 ? '' : 's'}</td>
    </tr>`).join('');

  writeFileSync(join(outputDir, 'index.html'), twoColumnPage({
    title: `Registries — ${projectName}`,
    breadcrumbs: [],
    headerHtml: `<div style="background:${COLORS.darkBlue};color:${COLORS.white};padding:0.75rem 1.25rem 0.9rem;">
    <span style="font-size:1.1rem;font-weight:800;">Registries</span>
    <span style="font-size:13px;color:rgba(255,255,255,0.7);margin-left:0.75rem;">Named entries the contracts cite across contexts, such as policies and patterns. Each opens its entries and where they're used.</span>
  </div>`,
    navHtml,
    mainHtml: `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;"><table>
      <thead><tr><th>Registry</th><th>Defined in</th><th>Entries</th><th>Used</th></tr></thead>
      <tbody>${tableRows}</tbody></table></div>`,
    navWidth: 220,
    extraStyle: `${CONTENT_STYLE}\n    #content { font-size: 14px; line-height: 1.5; }`,
  }));
}

// ── Entries ────────────────────────────────────────────────────────────────────

/**
 * Entries of a list-valued annotation, each with where it's used: a
 * registry's on its page, or one context's on its Annotations tab.
 *
 * @param {string} type - The annotation field
 * @param {Array<[string, object]>} entries - [id, its registry entry or {}]
 * @param {(id: string) => Map<string, Array<{section: string, key: string}>>} usagesOf - By domain
 * @param {object} clientData - What each domain's client exports as Annotations
 * @param {(id: string) => string} anchor - An entry's element id
 * @returns {{ navHtml: string, entriesHtml: string, unusedCount: number }}
 */
function listEntries(type, entries, usagesOf, clientData, anchor) {
  const countUsages = (domainMap) => [...domainMap.values()].reduce((n, locs) => n + locs.length, 0);
  const unusedCount = entries.filter(([id]) => !countUsages(usagesOf(id))).length;

  const navHtml = entries.map(([entryId]) => {
    const count = countUsages(usagesOf(entryId));
    const countStyle = count === 0 ? 'background:rgba(220,80,80,0.25);color:#f88;' : '';
    return `<a class="nav-link" href="#${anchor(entryId)}">
        <code style="font-size:10px;">${esc(entryId)}</code>
        <span class="nav-count" style="${countStyle}">${count}</span>
      </a>`;
  }).join('\n');

  const entriesHtml = entries.map(([entryId, entryMeta]) => {
    const domainMap = usagesOf(entryId);
    const totalUsages = countUsages(domainMap);
    const unused = totalUsages === 0;

    const description = entryMeta?.description
      ? `<div style="font-size:13px;color:${COLORS.text};margin:0.4rem 0 0.75rem;line-height:1.5;">${esc(String(entryMeta.description).trim())}</div>`
      : '';

    const domainRows = [...domainMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([domain, locs]) => {
      const chips = locs.sort((a, b) => a.key.localeCompare(b.key)).map(({ section, key }) =>
        usageChip(section, key, buildUsageHref(section, key, domain))
      ).join(' ');
      return `<div style="margin-bottom:0.5rem;">
          <div style="font-size:10px;font-weight:800;letter-spacing:0.07em;text-transform:uppercase;color:${COLORS.midBlue};margin-bottom:0.3rem;padding-bottom:0.2rem;border-bottom:1px solid ${COLORS.sandDark};">${esc(domain)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:0.3rem;">${chips}</div>
        </div>`;
    }).join('');

    const usageSection = unused
      ? `<div style="font-size:12px;color:#c0392b;font-style:italic;margin-top:0.5rem;">No usages found</div>`
      : `<div style="margin-top:0.25rem;">${domainRows}</div>`;

    // The client call that finds this entry's usages, in a domain whose
    // client exports Annotations.
    const clientDomains = [...domainMap.keys()].filter((d) => clientData[d]).sort();
    const side = clientDomains.length
      ? `<aside class="ann-side" data-type="${esc(type)}" data-id="${esc(entryId)}" data-domains='${esc(JSON.stringify(clientDomains))}'></aside>`
      : '';

    // Closed, a row like an operation's on the API pages; open, the
    // entry's usages beside its client call.
    return `<div id="${anchor(entryId)}" class="content-item">
        <details class="ann-card" style="border:1px solid ${unused ? 'rgba(220,80,80,0.4)' : COLORS.sandDark};${unused ? 'background:rgba(220,80,80,0.04);' : ''}">
          <summary class="ann-summary">
            <code style="font-size:12px;font-weight:700;">${esc(entryId)}</code>
            <span style="margin-left:auto;font-size:11px;color:${unused ? '#c0392b' : COLORS.midBlue};font-weight:600;">${totalUsages} usage${totalUsages === 1 ? '' : 's'}</span>
          </summary>
          <div class="ann-entry"><div>${description}${usageSection}</div>${side}</div>
        </details>
      </div>`;
  }).join('');

  return { navHtml, entriesHtml, unusedCount };
}

// ── A registry's page ──────────────────────────────────────────────────────────

function generateRegistryPage(key, typeData, registry, outputDir, indexHref, projectName, clientData = {}) {
  const type = registry.type ?? key;
  const entries = [...registry.entries.entries()];
  const { navHtml, entriesHtml, unusedCount } = listEntries(type, entries, (id) => typeData.data.get(id) ?? new Map(), clientData, entryAnchor);
  const mainHtml = `<div style="padding:2rem 0.5rem;">
      <h1 style="font-size:1.5rem;font-weight:700;color:${COLORS.darkBlue};margin-bottom:0.3rem;"><code>${esc(type)}</code></h1>
      <p style="color:#555;font-size:0.875rem;margin-bottom:1.5rem;">${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}${unusedCount > 0 ? ` · <span style="color:#c0392b;">${unusedCount} unused</span>` : ''}</p>
      ${entriesHtml}
    </div>`;

  writeFileSync(join(outputDir, `${slugify(key)}.html`), twoColumnPage({
    title: `${type} — Registries — ${projectName}`,
    breadcrumbs: [
      { label: 'Registries', href: indexHref },
      { label: type, href: '#' },
    ],
    headerHtml: '',
    navHtml,
    mainHtml: mainHtml + clientDataTag(clientData),
    navSearch: true,
    navWidth: 260,
    extraStyle: CLIENT_STYLE,
    extraScript: CLIENT_SCRIPT,
  }));
}

// ── A context's annotations ────────────────────────────────────────────────────

const SECTION_LABELS = { schema: 'Schema', operations: 'Operations', events: 'Events', facts: 'Facts' };

/**
 * A context's Annotations tab, {domain}.html: each schema field, operation,
 * event and fact it annotates, with everything annotated on it
 * (annotationRows, as the data dictionary shows a field's). The menu lists
 * them by section, grouped as the rules menu groups outputs (navGroups).
 */
function generateContextPage(domain, ann, show, outputDir, projectName, clientData) {
  const sections = SECTIONS
    .map((section) => [section, Object.entries(ann[section]).map(([key, entry]) => [key, annotationRows(entry, ann.registries, show)]).filter(([, rows]) => rows)])
    .filter(([, keys]) => keys.length);
  if (!sections.length) return 0;

  const anchor = (section, key) => entryAnchor(`${section}-${key}`);

  // Each section's keys under what they're part of; the section wraps its
  // groups, so the filter hides it with the last of them.
  const navHtml = sections.map(([section, keys]) => `<div class="nav-section"><div class="nav-section-label" style="font-size:12px;letter-spacing:0;text-transform:none;color:white;">${esc(SECTION_LABELS[section])}</div>
    ${navGroups(keys.map(([key]) => key), (key, shown) => `<a class="nav-link" href="#${anchor(section, key)}"><code>${esc(shown)}</code></a>`)}</div>`).join('\n');

  const card = (section, key, rows) => {
    const where = buildUsageHref(section, key, domain);
    const kinds = Object.keys(ann[section][key]).filter(show).map((f) => f.replace(/([A-Z])/g, ' $1').toLowerCase());
    return `<div id="${anchor(section, key)}" class="content-item">
        <details class="ann-card" style="border:1px solid ${COLORS.sandDark};">
          <summary class="ann-summary">
            <code style="font-size:12px;font-weight:700;">${esc(key)}</code>
            <span style="margin-left:auto;font-size:11px;color:#666;">${esc(kinds.join(' · '))}</span>
          </summary>
          <div class="ann-entry"><div>
            ${rows}
            ${where ? `<div style="margin-top:0.5rem;">${usageChip(section, key, where)}</div>` : ''}
          </div><aside class="ann-side" data-section="${esc(section)}" data-key="${esc(key)}" data-domains='${esc(JSON.stringify([domain]))}'></aside></div>
        </details>
      </div>`;
  };

  const mainHtml = sections.map(([section, keys]) => `<section style="margin-bottom:2rem;">
      <h2 style="font-size:1rem;font-weight:800;color:${COLORS.darkBlue};margin-bottom:0.75rem;">${esc(SECTION_LABELS[section])} <span style="font-size:12px;font-weight:400;color:#666;">${keys.length}</span></h2>
      ${keys.map(([key, rows]) => card(section, key, rows)).join('')}
    </section>`).join('');
  const total = sections.reduce((n, [, keys]) => n + keys.length, 0);

  writeFileSync(join(outputDir, `${domain}.html`), twoColumnPage({
    title: `${domain} annotations — ${projectName}`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd: `${total} annotated`,
    navHtml,
    mainHtml: `<div style="padding:0.5rem 0.5rem 2rem;">${mainHtml}</div>${clientDataTag(clientData)}`,
    navSearch: true,
    navWidth: 280,
    extraStyle: `${CLIENT_STYLE}\n${ANNOTATION_CSS}`,
    extraScript: CLIENT_SCRIPT,
  }));
  return 1;
}

// ── Build entry point ──────────────────────────────────────────────────────────

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
  const outputDir = join(contentDir, 'annotations-explorer');
  const indexHref = 'index.html';
  const { name: projectName } = config;
  const allowedAnnotations = config.annotations ? new Set(config.annotations) : null;
  const show = allowedAnnotations ? (field) => allowedAnnotations.has(field) : () => true;

  mkdirSync(outputDir, { recursive: true });
  readdirSync(outputDir).filter(f => f.endsWith('.html'))
    .forEach(f => rmSync(join(outputDir, f)));

  const registries = loadRegistries(docs);
  const byDomain = loadByDomain(docs);
  const allAnnotationTypes = scanAnnotations(byDomain);
  const clientData = clientAnnotations(byDomain);

  // Filter to allowed annotation types if configured
  const annotationTypes = allowedAnnotations
    ? new Map([...allAnnotationTypes].filter(([type]) => allowedAnnotations.has(registries.get(type)?.type ?? type)))
    : allAnnotationTypes;

  if (annotationTypes.size === 0) {
    console.error('  annotations-explorer: no annotation files found, skipping.');
    return;
  }

  generateIndexHtml(annotationTypes, registries, outputDir, projectName);

  for (const [type, typeData] of annotationTypes) {
    if (registries.has(type)) generateRegistryPage(type, typeData, registries.get(type), outputDir, indexHref, projectName, clientData);
  }

  // Each context's own annotations, for its Annotations tab.
  const contexts = [...byDomain].reduce((n, [domain, ann]) => n + generateContextPage(domain, ann, show, outputDir, projectName, clientData), 0);

  console.error(`  annotations-explorer: ${annotationTypes.size} types, ${contexts} contexts`);
}
