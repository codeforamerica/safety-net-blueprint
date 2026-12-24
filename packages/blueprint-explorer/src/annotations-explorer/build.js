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
import { esc, usageChip, dataDictFieldHref, stateMachineDocsHref, rulesDocsHref, eventCatalogHref, annotationRows, ANNOTATION_CSS, navGroups, titleBand, titleCase, groupedMenu } from '../lib/html.js';
import { loadAnnotations, SECTIONS } from '../annotations.js';
import { loadRegistries, registryPage, domainRegistriesPage } from '../lib/registries.js';
import { COLORS } from '../lib/theme.js';
import { namespaceOf, clientImport } from '../lib/typescript.js';

// ── Annotation scanning ────────────────────────────────────────────────────────

/**
 * Each context's annotations, merged (loadAnnotations), by domain.
 *
 * Returns: Map<domain, { ...each of SECTIONS, registries }>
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

// ── The page's example of reading these in code ─────────────────────────────────

const CLIENT_STYLE = `
  .ann-card { border-radius: 6px; margin-bottom: 0.4rem; background: #fff; }
  .ann-summary { display: flex; align-items: center; gap: 0.5rem; padding: 0.55rem 1rem; cursor: pointer; list-style: none; }
  .ann-summary::-webkit-details-marker { display: none; }
  .ann-summary::before { content: '\\25B8'; font-size: 10px; color: #888; }
  details[open] > .ann-summary::before { content: '\\25BE'; }
  details[open] > .ann-summary { border-bottom: 1px solid #eee; }
  .ann-entry { padding: 0.75rem 1rem 0.9rem; }
  .ann-example { margin-bottom: 1.5rem; max-width: 52rem; }
  .ann-example p { font-size: 13px; color: #555; margin: 0 0 6px; }
  .try-code { border: 1px solid #e3e1f5; border-radius: 4px; overflow: hidden; }
  .try-code .tabs { display: flex; align-items: center; gap: 2px; padding: 4px 6px; background: #f6f5fd; border-bottom: 1px solid #e3e1f5; font-size: 11px; }
  .try-code .tabs .tab { font: 600 11px var(--font-sans); padding: 3px 10px; border-radius: 3px; background: var(--color-primary); color: #fff; }
  .try-code .tabs .target { margin-left: auto; color: #777; font: 11px var(--font-mono); }
  .try-code .tabs button.copy { margin-left: 8px; font: 600 11px var(--font-sans); padding: 3px 10px; border: 1px solid #c7c4ea; border-radius: 3px; background: #fff; color: #555; cursor: pointer; }
  .try-code pre { margin: 0; padding: 10px 12px; background: #1e1b3a; color: #e6e4f5; font: 11.5px/1.5 var(--font-mono); overflow: auto; white-space: pre; }
`;

// Runs in the page: an entry opens when the address or the sidebar goes to
// it, as an operation does on the API pages, and Copy copies the example.
const CLIENT_SCRIPT = `
(() => {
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
  for (const copy of document.querySelectorAll('.try-code .copy')) {
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(copy.closest('.try-code').querySelector('pre').textContent); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy'; }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
    };
  }
})();
`;

/** A property access, dotted where the name allows. */
const prop = (name) => (/^[A-Za-z_$][\w$]*$/.test(name) ? `.${name}` : `['${name}']`);

/** The call that reads everything annotated on one key. */
const lookupCall = (domain, section, key) =>
  [`// Everything annotated on ${key}`, `const annotations = ${namespaceOf(domain)}.Annotations${prop(section)}['${key}'];`];

/** The call that finds every key marked with a registry's entry, in the sections of a domain's annotations that have it. */
function findCall(domain, sections, type, id) {
  const at = `${namespaceOf(domain)}.Annotations`;
  return sections.length === 1
    ? [`// The ${sections[0]} entries marked ${id}`,
      `const found = Object.entries(${at}${prop(sections[0])})`,
      `  .filter(([, a]) => a${prop(type)}?.includes('${id}'))`,
      '  .map(([key]) => key);']
    : [`// Everything marked ${id}, as section.key`,
      `const found = Object.entries(${at}).flatMap(([section, entries]) =>`,
      '  Object.entries(entries)',
      `    .filter(([, a]) => a${prop(type)}?.includes('${id}'))`,
      "    .map(([key]) => section + '.' + key));"];
}

/**
 * Once at the top of a page: that the generated client has these
 * annotations, as it has every domain's, and an example of reading them.
 *
 * @param {string} domain
 * @param {string[]} lines - The example, after the import
 * @param {string} what - What the example does, for the sentence above it
 */
function clientExample(domain, lines, what) {
  const code = [clientImport(namespaceOf(domain)), '', ...lines].join('\n');
  return `<div class="ann-example">
      <p>The generated TypeScript client has these annotations, so your code can read them. For example, ${esc(what)}:</p>
      <div class="try-code"><div class="tabs"><span class="tab">TypeScript</span><span class="target">runs in your code</span><button type="button" class="copy">Copy</button></div><pre>${esc(code)}</pre></div>
    </div>`;
}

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
 * The Registries page: the registries the contracts declare, whether or not
 * their annotations cite them, one row each, by the domain that defines
 * them, with a menu of the domains and their registries, as the APIs and
 * Events pages have; and each domain's own, its Registries tab. A domain's
 * own field annotations are on its Annotations tab.
 */
function generateIndexHtml(annotationTypes, registries, outputDir, projectName) {
  const rows = [...annotationTypes].filter(([type]) => registries.has(type)).sort(([a], [b]) => a.localeCompare(b)).map(([type, { data }]) => {
    const registry = registries.get(type);
    return { page: registryPage(type), label: registry.type ?? type, domain: registry.domain, ...registryCounts(registry, data) };
  });
  if (!rows.length) return;

  // By the domain that defines them, in the domains' order.
  const domains = [...new Set(rows.map((r) => r.domain ?? ''))].sort();
  const definedIn = (domain) => rows.filter((r) => (r.domain ?? '') === domain);
  const menu = (shown) => groupedMenu(shown.map((domain) => ({
    label: titleCase(domain), href: domainRegistriesPage(domain), items: definedIn(domain).map((r) => ({ label: r.label, href: r.page })),
  })));
  // For each domain, its registries, which the search filters, after a
  // heading row when there's more than one domain, which goes with the last
  // of them.
  const table = (shown) => `<div style="background:${COLORS.white};border:1px solid ${COLORS.sandDark};border-radius:8px;overflow:hidden;"><table>
      <thead><tr><th>Registry</th><th>Entries</th><th>Used</th></tr></thead>
      ${shown.map((domain) => `<tbody>${[
    ...(shown.length > 1 ? [`<tr><th colspan="3" style="background:${COLORS.paleBlue};">${esc(titleCase(domain))}</th></tr>`] : []),
    ...definedIn(domain).map((r) => `<tr class="content-item">
      <td><a href="${esc(r.page)}">${esc(r.label)}</a></td>
      <td>${r.entryCount} entr${r.entryCount === 1 ? 'y' : 'ies'}</td>
      <td>${r.usageCount ? `${r.usageCount} usage${r.usageCount === 1 ? '' : 's'}` : 'not cited'}</td>
    </tr>`),
  ].join('')}</tbody>`).join('')}</table></div>`;
  const style = `${CONTENT_STYLE}\n    #content { font-size: 14px; line-height: 1.5; }`;

  writeFileSync(join(outputDir, 'index.html'), twoColumnPage({
    title: `Registries — ${projectName}`,
    breadcrumbs: [],
    headerHtml: titleBand({
      title: 'Registries',
      about: 'Named entries the contracts define, such as policies and patterns. Each opens its entries and where annotations cite them.',
    }),
    navHtml: menu(domains),
    mainHtml: table(domains),
    navWidth: 220,
    navSearch: true,
    extraStyle: style,
  }));
  // Each domain's, under its header (context-tabs.js).
  for (const domain of domains.filter(Boolean)) {
    const count = definedIn(domain).length;
    writeFileSync(join(outputDir, domainRegistriesPage(domain)), twoColumnPage({
      title: `${titleCase(domain)} registries — ${projectName}`,
      breadcrumbs: [],
      contextEnd: `${count} registr${count === 1 ? 'y' : 'ies'}`,
      headerHtml: '',
      navHtml: menu([domain]),
      mainHtml: table([domain]),
      navWidth: 220,
      navSearch: true,
      extraStyle: style,
    }));
  }
}

// ── Entries ────────────────────────────────────────────────────────────────────

/**
 * Entries of a list-valued annotation, each with where it's used: a
 * registry's on its page, or one context's on its Annotations tab.
 *
 * @param {Array<[string, object]>} entries - [id, its registry entry or {}]
 * @param {(id: string) => Map<string, Array<{section: string, key: string}>>} usagesOf - By domain
 * @param {(id: string) => string} anchor - An entry's element id
 * @param {boolean} [cited] - Whether any annotation cites the list. A registry
 *   none cites, such as one other contracts use, lists its entries with no counts.
 * @returns {{ navHtml: string, entriesHtml: string, unusedCount: number }}
 */
function listEntries(entries, usagesOf, anchor, cited = true) {
  const countUsages = (domainMap) => [...domainMap.values()].reduce((n, locs) => n + locs.length, 0);
  const unusedCount = cited ? entries.filter(([id]) => !countUsages(usagesOf(id))).length : 0;

  const navHtml = entries.map(([entryId]) => {
    const count = countUsages(usagesOf(entryId));
    const countStyle = count === 0 ? 'background:rgba(220,80,80,0.25);color:#f88;' : '';
    return `<a class="nav-link" href="#${anchor(entryId)}">
        <code style="font-size:10px;">${esc(entryId)}</code>
        ${cited ? `<span class="nav-count" style="${countStyle}">${count}</span>` : ''}
      </a>`;
  }).join('\n');

  const entriesHtml = entries.map(([entryId, entryMeta]) => {
    const domainMap = usagesOf(entryId);
    const totalUsages = countUsages(domainMap);
    const unused = cited && totalUsages === 0;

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

    const usageSection = !cited ? '' : unused
      ?`<div style="font-size:12px;color:#c0392b;font-style:italic;margin-top:0.5rem;">No usages found</div>`
      : `<div style="margin-top:0.25rem;">${domainRows}</div>`;

    // Closed, a row like an operation's on the API pages; open, the
    // entry's description and usages.
    return `<div id="${anchor(entryId)}" class="content-item">
        <details class="ann-card" style="border:1px solid ${unused ? 'rgba(220,80,80,0.4)' : COLORS.sandDark};${unused ? 'background:rgba(220,80,80,0.04);' : ''}">
          <summary class="ann-summary">
            <code style="font-size:12px;font-weight:700;">${esc(entryId)}</code>
            ${cited ? `<span style="margin-left:auto;font-size:11px;color:${unused ? '#c0392b' : COLORS.midBlue};font-weight:600;">${totalUsages} usage${totalUsages === 1 ? '' : 's'}</span>` : ''}
          </summary>
          <div class="ann-entry">${description}${usageSection}</div>
        </details>
      </div>`;
  }).join('');

  return { navHtml, entriesHtml, unusedCount };
}

// ── A registry's page ──────────────────────────────────────────────────────────

function generateRegistryPage(key, typeData, registry, outputDir, projectName) {
  const type = registry.type ?? key;
  const entries = [...registry.entries.entries()];
  const cited = typeData.data.size > 0;
  const usagesOf = (id) => typeData.data.get(id) ?? new Map();
  const { navHtml, entriesHtml, unusedCount } = listEntries(entries, usagesOf, entryAnchor, cited);

  // The example: finding what the first cited entry marks, in the first domain that cites it.
  const example = (() => {
    for (const [id] of entries) {
      const [domain, locs] = [...usagesOf(id)][0] ?? [];
      if (!domain) continue;
      const sections = [...new Set(locs.map((loc) => loc.section))];
      return clientExample(domain, [...findCall(domain, sections, type, id), '', ...lookupCall(domain, locs[0].section, locs[0].key)], `finding what's marked ${id}`);
    }
    return '';
  })();

  const mainHtml = `<div style="padding:2rem 0.5rem;">
      <h1 style="font-size:1.5rem;font-weight:700;color:${COLORS.darkBlue};margin-bottom:1.5rem;">${esc(type)}</h1>
      ${example}
      ${entriesHtml}
    </div>`;

  writeFileSync(join(outputDir, registryPage(key)), twoColumnPage({
    title: `${type} — Registries — ${projectName}`,
    // Under the header of the domain that defines it, its Registries tab's (context-tabs.js).
    breadcrumbs: [],
    contextEnd: `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}${cited ? '' : ' · no annotation cites it'}${unusedCount > 0 ? ` · <span style="color:#c0392b;">${unusedCount} unused</span>` : ''}`,
    headerHtml: '',
    navHtml,
    mainHtml,
    navSearch: true,
    navWidth: 260,
    extraStyle: CLIENT_STYLE,
    extraScript: CLIENT_SCRIPT,
  }));
}

// ── A context's annotations ────────────────────────────────────────────────────

const SECTION_LABELS = { schema: 'Schema', operations: 'Operations', 'state-machine': 'States', registry: 'Registry entries', events: 'Events', facts: 'Facts' };

/**
 * A context's Annotations tab, {domain}.html: each schema field, operation,
 * event and fact it annotates, with everything annotated on it
 * (annotationRows, as the data dictionary shows a field's). The menu lists
 * them by section, grouped as the rules menu groups outputs (navGroups).
 */
function generateContextPage(domain, ann, show, outputDir, projectName) {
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
          <div class="ann-entry">
            ${rows}
            ${where ? `<div style="margin-top:0.5rem;">${usageChip(section, key, where)}</div>` : ''}
          </div>
        </details>
      </div>`;
  };

  const mainHtml = sections.map(([section, keys]) => `<section style="margin-bottom:2rem;">
      <h2 style="font-size:1rem;font-weight:800;color:${COLORS.darkBlue};margin-bottom:0.75rem;">${esc(SECTION_LABELS[section])} <span style="font-size:12px;font-weight:400;color:#666;">${keys.length}</span></h2>
      ${keys.map(([key, rows]) => card(section, key, rows)).join('')}
    </section>`).join('');
  const total = sections.reduce((n, [, keys]) => n + keys.length, 0);
  // The example: reading the first of them.
  const [firstSection, [[firstKey]]] = sections[0];
  const example = clientExample(domain, lookupCall(domain, firstSection, firstKey), `reading what's annotated on ${firstKey}`);

  writeFileSync(join(outputDir, `${domain}.html`), twoColumnPage({
    title: `${domain} annotations — ${projectName}`,
    breadcrumbs: [],
    headerHtml: '',
    contextEnd: `${total} annotated`,
    navHtml,
    mainHtml: `<div style="padding:0.5rem 0.5rem 2rem;">${example}${mainHtml}</div>`,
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
  const { name: projectName } = config;
  const allowedAnnotations = config.annotations ? new Set(config.annotations) : null;
  const show = allowedAnnotations ? (field) => allowedAnnotations.has(field) : () => true;

  mkdirSync(outputDir, { recursive: true });
  readdirSync(outputDir).filter(f => f.endsWith('.html'))
    .forEach(f => rmSync(join(outputDir, f)));

  const registries = loadRegistries(docs);
  const byDomain = loadByDomain(docs);
  const allAnnotationTypes = scanAnnotations(byDomain);

  // Filter to allowed annotation types if configured
  const annotationTypes = allowedAnnotations
    ? new Map([...allAnnotationTypes].filter(([type]) => allowedAnnotations.has(registries.get(type)?.type ?? type)))
    : allAnnotationTypes;

  // Every registry the contracts declare has a page, whether or not an annotation cites it.
  for (const [key, registry] of registries) {
    if (!annotationTypes.has(key) && (!allowedAnnotations || allowedAnnotations.has(registry.type))) {
      annotationTypes.set(key, { isArray: true, data: new Map() });
    }
  }

  if (annotationTypes.size === 0) {
    console.error('  annotations-explorer: no annotation files found, skipping.');
    return;
  }

  generateIndexHtml(annotationTypes, registries, outputDir, projectName);

  for (const [type, typeData] of annotationTypes) {
    if (registries.has(type)) generateRegistryPage(type, typeData, registries.get(type), outputDir, projectName);
  }

  // Each context's own annotations, for its Annotations tab.
  const contexts = [...byDomain].reduce((n, [domain, ann]) => n + generateContextPage(domain, ann, show, outputDir, projectName), 0);

  console.error(`  annotations-explorer: ${annotationTypes.size} types, ${contexts} contexts`);
}
