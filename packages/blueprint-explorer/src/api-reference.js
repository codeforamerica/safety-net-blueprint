#!/usr/bin/env node
/**
 * API Reference Explorer build
 *
 * Generates a static, no-server-required API reference from all resolved
 * *-openapi.yaml files. Uses @apidevtools/json-schema-ref-parser to
 * fully dereference external $refs before rendering.
 *
 * Output, in api-reference/:
 *   DOMAIN-RESOURCE.html — a page for each resource and registry of a domain
 *   DOMAIN.json          — the domain's pages in order, which the site's menu
 *                          lists under Resources (lib/site-menu.js)
 *
 * Usage: node build.js
 */

import { writeFileSync, readFileSync, readdirSync, mkdirSync, rmSync, existsSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { COLORS } from './lib/theme.js';
import { esc, orList, titleCase, singularTitle, sentenceCase, splitFirstSentence, annotationsUnder, ANNOTATION_CSS, registryPageHref, eventCatalogHref, objectSlug, statusBadge, methodBadge, typeBadge, expandChip, fieldNameLink, rulesDocsHref, firstSentence } from './lib/html.js';
import { HTTP_METHODS, apiPageIndex, documented, eventAnchor, eventPages, recordPages, resourceOf, resourcePage, domainOf, guidesMarker } from './lib/api-pages.js';
import { domainName, slugOf, words } from './lib/names.js';
import { hiddenResources, isHiddenResource } from './lib/config.js';
import { stateMachineIndex } from './lib/state-machines.js';
import { eventsOf } from './lib/events.js';
import { externalSendersOf } from './lib/event-senders.js';
import { loadAnnotations } from './annotations.js';
import { loadRegistries, registryEntryAnchor, registryPage } from './lib/registries.js';
import { stepsHtml, stateBadge, STEPS_CSS } from './state-machine-docs/steps-html.js';
import { inlineMd, renderMarkdown } from './lib/markdown.js';
import { twoColumnPage, tableStyle, restHtml } from './lib/layout.js';
import { extract } from '@codeforamerica/blueprint-core';
import { PLATFORM } from './context-map/resolve-config.js';
import { dereferenceDoc, nodeAt, MEANINGS } from './lib/dereference.js';
import { OPERATION_STYLE, OPERATION_SCRIPT, renderCodeSamples } from './lib/operation-page.js';
import { byFieldName, listItemOf } from './lib/schemas.js';
import { fieldRow, fieldType, REQUIRED } from './lib/fields.js';

const __dirname  = dirname(fileURLToPath(import.meta.url));

/**
 * Follow an external `$defs` ref to the schema it names.
 *
 * `fileMap` is the sibling documents this spec points at, keyed by the ref's
 * file part as written, from `extract(docs, 'references')`.
 *
 * @param {string} ref
 * @param {Map<string, object>} fileMap
 * @returns {object|null}
 */
function resolveDefRef(ref, fileMap) {
  if (typeof ref !== 'string') return null;
  const hashIdx = ref.indexOf('#');
  if (hashIdx === -1) return null;

  const file = ref.slice(0, hashIdx);
  const content = fileMap.get(file) ?? fileMap.get(file.replace(/^\.\//, ''));
  return content ? nodeAt(content, ref.slice(hashIdx)) : null;
}



/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export async function build({ contentDir, docs, config }) {

const outDir = resolve(contentDir, 'api-reference');
const { name: projectName } = config;
mkdirSync(outDir, { recursive: true });
readdirSync(outDir).filter(f => f.endsWith('.html') || f.endsWith('.json')).forEach(f => rmSync(resolve(outDir, f)));

// Every component library merged, then partitioned by what OpenAPI says each
// object is. Matching on shape rather than on a filename or a per-file type
// means libraries can be added, renamed or split without touching this.
const allComponents = Object.assign(
  {},
  ...docs.filter((d) => d.type === 'components').map((d) => d.content)
);
const componentsWhere = (predicate) =>
  Object.fromEntries(Object.entries(allComponents).filter(([, v]) => predicate(v)));

// Parameter Objects — covers SearchQueryParam, LimitParam, etc.
const sharedParams = componentsWhere(v => v?.in && v?.name);

// Response Objects. `description` without `type` distinguishes them from the
// schema entries that share these files.
const sharedResponses = componentsWhere(v => v?.description && !v?.type);

// ── Load + dereference all OpenAPI specs ──────────────────────────────────

// Where each document's refs into the others of the set lead.
const references = extract(docs, 'references');
// What each error code is (Problem Details), the platform's problems registry, for the links from each error to its entry.
const problems = extract(docs, 'registries')[PLATFORM]?.problems ?? {};
// The menu's heading for a domain's registries, in a domain other than the
// platform's, where they're under the Registries API's own resource.
const REGISTRIES = 'Registries';
// The Registries API's calls on one registry (platform-registries-openapi.yaml), by
// operationId, as the mock serves them: listing its entries, and getting one.
const REGISTRY_CALLS = { list: 'listRegistryEntries', get: 'getRegistryEntry' };
// The path parameters those calls name a registry by: /registry/{domain}/{type}.
const REGISTRY_PARAMS = ['domain', 'type'];
const byPath = new Map(docs.map((d) => [d.path, d]));

const specs = (
  await Promise.all(
    documented(docs)
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath))
      .map(async (doc) => {
        // The document's own name, to find its source files by. Its page is its domain's.
        const slug = doc.relativePath.split('/').pop().replace(/-openapi\.yaml$/, '');
        try {
          const raw  = doc.content;
          const spec = await dereferenceDoc(doc, docs);
          if (!spec?.info || !spec?.paths) return null;
          // The documents its refs reach in the set, by URL or by relative path.
          const fileMap = new Map(references
            .filter((r) => r.from === doc.path && r.document && byPath.has(r.document))
            .map((r) => [r.ref.split('#')[0], byPath.get(r.document).content]));
          return { slug, domain: doc.domain ?? spec.info?.['x-domain'], spec, raw, fileMap, doc };
        } catch {
          return null;
        }
      })
  )
).filter(Boolean);

// ── Constants ─────────────────────────────────────────────────────────────


// ── Endpoint relationship index ───────────────────────────────────────────
// Maps "method:path" → { type, domain, resource?, id } from x-relationship on generated
// operations. Used to link endpoints back to their source contract artifacts.

const relIndex = new Map(); // "method:path" → { type, domain, resource?, id }

try {
  for (const entry of documented(docs)) {
    for (const [path, pathItem] of Object.entries(entry.content?.paths ?? {})) {
      for (const method of HTTP_METHODS) {
        const op = pathItem?.[method];
        if (!op) continue;
        const rel = op['x-relationship'];
        if (!rel?.type || rel.type === 'fk') continue;
        // Answered outside the contracts: it names no artifact, so it has no id.
        if (rel.type !== 'external' && (!rel.domain || !rel.id)) continue;
        relIndex.set(`${method}:${path}`, rel);
      }
    }
  }
} catch { /* a document that can't be read — silently skip */ }

// ── What the resource pages say about each record ─────────────────────────

const apiDocs = docs.filter((d) => d.type === 'openapi');
// The state machines: what an action does, who sends each event and who receives it.
const smIndex = stateMachineIndex(docs);
const asyncapis = docs.filter((d) => d.type === 'asyncapi');
const allEvents = eventsOf(asyncapis);
const outsideSenders = externalSendersOf(asyncapis);
const docsByPath = new Map(docs.map((d) => [d.path, d]));
const recordPageOf = recordPages(apiDocs);
const eventPageOf = eventPages(apiDocs);
// The registries, each with a page among its domain's resources.
const allRegistries = loadRegistries(docs);

// The annotation fields the settings show, every one when they name none.
const shownAnnotation = config.annotations ? (field) => config.annotations.includes(field) : () => true;
// Each resource's page, to its name, for the links that name it.
const resourceNames = new Map([...apiPageIndex(apiDocs)].map(([key, page]) => {
  const [domain, method, path] = key.split(' ');
  const operation = apiDocs.find((d) => domainOf(d) === domain && d.content?.paths?.[path]?.[method])?.content.paths[path][method];
  return [page, resourceOf(operation, path)];
}));

// ── Enum display ──────────────────────────────────────────────────────────

/**
 * A field's values, a row each, every enum the same way, with what each
 * means beside it when the contract says (MEANINGS, lib/dereference.js).
 */
function renderEnumValues(values, meanings = new Map()) {
  if (!values?.length) return '';
  return `<div class="values-table"><span class="values-label">Values</span><span></span>${values.map((value) => `<div class="value-row"><code class="value-chip">${esc(String(value))}</code><span>${inlineMd(meanings.get(String(value)) ?? '')}</span></div>`).join('')}</div>`;
}

/** A field's row on its resource's page, by its path, as the data dictionary names it: session.subjectType. */
const fieldAnchor = (path) => `field-${path}`;


/** The fields an object has, through allOf and array items, for a preview. */
function childNames(schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 4) return [];
  if (schema.type === 'array' && schema.items) return childNames(schema.items, depth + 1);
  return [...new Set([
    ...Object.keys(schema.properties ?? {}),
    ...(schema.allOf ?? []).flatMap((part) => childNames(part, depth + 1)),
  ])];
}

/** A collapsed object's fields at a glance, as API docs show them: `{ city, state, street, +1 }`. */
function childPreview(schema) {
  const names = childNames(schema).sort();
  if (!names.length) return '';
  const shown = names.slice(0, 3);
  return `<span class="fpreview">{ ${shown.map(esc).join(', ')}${names.length > shown.length ? `, +${names.length - shown.length}` : ''} }</span>`;
}

// ── Schema type inference ─────────────────────────────────────────────────

function typeStr(schema) {
  if (!schema || typeof schema !== 'object') return 'any';
  // OAS 3.1 allows type to be an array e.g. ["string", "null"]
  if (Array.isArray(schema.type)) {
    const nonNull = schema.type.filter(t => t !== 'null');
    return nonNull.length ? nonNull.join('|') : 'null';
  }
  if (schema.type === 'array') {
    const items = schema.items;
    const inner = items ? (items.enum ? 'enum' : typeStr(items)) : 'any';
    return `array[${inner}]`;
  }
  if (schema.enum)       return 'enum';
  if (schema.type)       return String(schema.type);
  if (schema.const !== undefined) return schema.const === null ? 'null' : typeof schema.const;
  if (schema.allOf) {
    for (const s of schema.allOf) {
      if (s && typeof s === 'object' && s.type) return typeStr(s);
    }
    return 'object';
  }
  if (schema.oneOf)      return 'oneOf';
  if (schema.anyOf)      return 'anyOf';
  if (schema.properties) return 'object';
  return 'any';
}

// ── Schema renderer ───────────────────────────────────────────────────────
//
// Renders a schema as a nested property tree. depth guards against cycles
// in self-referential schemas (e.g. recursive tree nodes).
//
// rawSchemas: raw.components.schemas — used to detect named $ref chips at
//             each level so that composition is visible instead of a flat dump.
// rawSchema:  the raw (pre-dereference) counterpart of `schema` at this level,
//             used to read property-level $ref names before they were resolved.

const SCHEMA_PREFIX = '#/components/schemas/';

/** Collect raw property definitions from a raw schema, flattening allOf parts.
 *  Handles the common pattern of allOf: [{ $ref: BaseSchema }, { properties: {...} }]
 *  where properties are split across allOf entries.
 *  When fileMap is provided, external $defs refs (e.g. ./schemas/domain/foo.yaml#/$defs/Bar)
 *  are followed via resolveExternalDefRef so their properties are included. */
function getRawProps(rawSchema, fileMap = null) {
  if (!rawSchema || typeof rawSchema !== 'object') return {};
  // Both: an allOf's parts, then the fields written beside it.
  const parts = Array.isArray(rawSchema.allOf) ? rawSchema.allOf.map(s => {
    if (typeof s?.['$ref'] === 'string' && !s['$ref'].startsWith('#') && fileMap) {
      const sourceSchema = resolveDefRef(s['$ref'], fileMap);
      return getRawProps(sourceSchema, fileMap);
    }
    return getRawProps(s, fileMap);
  }) : [];
  return Object.assign({}, ...parts, rawSchema.properties ?? {});
}

/** Extract a named component schema ref from a raw property definition.
 *  Returns { name, isArray } when the property references a named schema,
 *  or null when it is an anonymous/inline type.
 *  Handles both #/components/schemas/Name and external file#/$defs/Name refs. */
function namedPropRef(rawProp) {
  if (!rawProp || typeof rawProp !== 'object') return null;

  const extractRef = (ref) => (typeof ref === 'string' ? ref.split('#').pop().split('/').filter(Boolean).pop() ?? null : null);

  // Direct object ref
  const directName = extractRef(rawProp['$ref']);
  if (directName) return { name: directName, isArray: false };

  // allOf wrapping a single ref (common OAS pattern for description overrides)
  if (Array.isArray(rawProp.allOf)) {
    for (const s of rawProp.allOf) {
      const n = extractRef(s?.['$ref']);
      if (n) return { name: n, isArray: false };
    }
  }

  // Array of named schema items: { type: 'array', items: { $ref: '...' } }
  if (rawProp.type === 'array') {
    const itemName = extractRef(rawProp.items?.['$ref']);
    if (itemName) return { name: itemName, isArray: true };
  }

  return null;
}

/** Render a oneOf/anyOf schema as a collapsible "(one of)" row with per-variant accordions.
 *  @param {string|null} typeName  Optional schema name to show as a type chip (e.g. "EvaluationFact") */
function renderOneOfBlock(variants, discriminatorProp, depth, rawSchemas, fileMap, typeName = null, fieldPath = '', about = {}) {
  const pad = 0;
  const variantPad = pad;
  const variantsHtml = variants.map(v => {
    let title = v.title;
    if (!title && discriminatorProp) {
      const enumVal = v.properties?.[discriminatorProp]?.enum?.[0]
        ?? v.properties?.[discriminatorProp]?.const;
      if (enumVal != null) title = `${discriminatorProp}: ${enumVal}`;
    }
    title ??= v.description?.split(/[.,]/)[0]?.trim() ?? 'Variant';
    const inner = renderProps(v, depth + 1, rawSchemas, null, fileMap, fieldPath, about);
    return `<details style="border-top:1px solid #ede8f5;">
      <summary style="list-style:none;cursor:pointer;display:flex;align-items:baseline;gap:6px;padding:4px ${variantPad}px;background:rgba(124,92,191,0.03);">
        <span class="chevron" style="font-size:var(--text-xs);color:#7c5cbf;flex-shrink:0;margin-top:2px;">&#x25B6;</span>
        <span style="font-size:var(--text-xs);font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#7c5cbf;">${esc(title)}</span>
      </summary>
      ${inner || `<div style="padding:4px ${variantPad + 20}px;font-size:var(--text-xs);color:#aaa;font-style:italic;">No additional fields</div>`}
    </details>`;
  }).join('');
  const typeChip = typeName
    ? `<span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.midBlue};background:${COLORS.paleBlue};border:1px solid ${COLORS.lightBlue};border-radius:4px;padding:1px 6px;">${esc(typeName)}</span>`
    : '';
  return `<div style="padding:7px 0;">
    <details>
      <summary style="list-style:none;cursor:pointer;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
        <span class="chevron" style="font-size:var(--text-xs);color:#aaa;flex-shrink:0;margin-top:2px;">&#x25B6;</span>
        <span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:#aaa;">(one of)</span>
        ${typeChip}
      </summary>
      <div class="nested">${variantsHtml}</div>
    </details>
  </div>`;
}

/**
 * A schema's fields, as a list: `id` first, then the rest alphabetically,
 * across every part of an `allOf`; what isn't a named field, such as a
 * `oneOf`'s variants, after them.
 */
function renderProps(...args) {
  const rows = fieldRows(...args);
  const named = rows.filter((row) => row.name !== null).sort((a, b) => byFieldName(a.name, b.name));
  return [...named, ...rows.filter((row) => row.name === null)].map((row) => row.html).join('');
}

/** Each of a schema's rows, by its field's name, or null for one that isn't a field's. */
function fieldRows(schema, depth = 0, rawSchemas = null, rawSchema = null, fileMap = null, fieldPath = '', about = {}, alsoRequired = []) {
  if (depth > 8 || !schema || typeof schema !== 'object') return [];
  const unnamed = (html) => (html ? [{ name: null, html }] : []);

  // Merge allOf into a single view, propagating the correct raw schema for each entry.
  // A part may only list what's required of fields another part declares —
  // `allOf: [{ $ref: Writable }, { required: [...] }]` — so every part's
  // required list applies to the fields of all of them.
  // Fields written beside the allOf, in the schema itself, are one more part.
  if (schema.allOf) {
    const { allOf, ...own } = schema;
    const { allOf: rawAllOf = [], ...rawOwn } = rawSchema ?? {};
    const required = [...alsoRequired, own.required ?? [], ...allOf.flatMap((part) => part?.required ?? [])].flat();
    const parts = allOf
      .filter(s => s && typeof s === 'object')
      .map((s, i) => {
        const rawEntry = rawAllOf[i];
        let entryRaw = null;
        if (rawEntry?.['$ref'] && !rawEntry['$ref'].startsWith('#') && fileMap) {
          entryRaw = resolveDefRef(rawEntry['$ref'], fileMap) ?? null;
        } else if (rawEntry && !rawEntry['$ref']) {
          entryRaw = rawEntry;
        }
        return fieldRows(s, depth, rawSchemas, entryRaw, fileMap, fieldPath, about, required);
      })
      .flat();
    const ownRows = own.properties || own.oneOf || own.anyOf
      ? fieldRows(own, depth, rawSchemas, rawSchema ? rawOwn : null, fileMap, fieldPath, about, required)
      : [];
    return [...parts, ...ownRows];
  }

  // Render array schemas as a collapsible "[] items" row showing the item shape
  if (schema.type === 'array' && schema.items && typeof schema.items === 'object') {
    const pad = 0;
    const items = schema.items;
    const rawItems = rawSchema?.items ?? null;
    const rawItemRef = rawItems?.['$ref'] ?? null;
    const itemRefName = rawItemRef ? (namedPropRef({ '$ref': rawItemRef })?.name ?? null) : null;
    const itemTypeLabel = itemRefName ?? typeStr(items);
    const innerHtml = renderProps(items, depth + 1, rawSchemas, itemRefName ? (rawSchemas?.[itemRefName] ?? null) : rawItems, fileMap, fieldPath, about);
    const typeChip = `<span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.midBlue};background:${COLORS.paleBlue};border:1px solid ${COLORS.lightBlue};border-radius:4px;padding:1px 6px;">${esc(itemTypeLabel)}</span>`;
    return unnamed(`<div style="padding:7px 0;">
      <details>
        <summary style="list-style:none;cursor:pointer;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
          <span class="chevron" style="font-size:var(--text-xs);color:#aaa;flex-shrink:0;margin-top:2px;">&#x25B6;</span>
          <span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:#aaa;">[] items</span>
          ${typeChip}
        </summary>
        ${innerHtml
          ? `<div class="nested">${innerHtml}</div>`
          : `<div style="padding:6px 12px 6px ${pad + 20}px;font-size:var(--text-xs);color:#aaa;font-style:italic;">No additional fields</div>`}
      </details>
    </div>`);
  }

  // Render oneOf/anyOf as a collapsible "(one of)" row containing per-variant accordions
  if (schema.oneOf || schema.anyOf) {
    const typeName = schema.title ?? schema['x-schema-name'] ?? null;
    return unnamed(renderOneOfBlock(schema.oneOf ?? schema.anyOf, schema.discriminator?.propertyName ?? null, depth, rawSchemas, fileMap, typeName, fieldPath, about));
  }

  const props    = schema.properties ?? {};
  const reqs     = new Set([...(schema.required ?? []), ...alsoRequired]);
  const rawProps = getRawProps(rawSchema, fileMap);

  // Render additionalProperties as a synthetic "* (any key)" row when there
  // are no explicit properties — covers map-typed schemas like EvaluationResult.
  const additionalPropsHtml = (() => {
    if (Object.keys(props).length > 0) return '';
    const ap = schema.additionalProperties;
    if (!ap || typeof ap !== 'object') return '';
    // Prefer the raw ref name (works for both component and external base schema refs)
    // since the dereferenced schema has already had $ref replaced with the inline object.
    const rawApRef = rawSchema?.additionalProperties?.['$ref'] ?? ap['$ref'] ?? null;
    const refName = rawApRef ? (namedPropRef({ '$ref': rawApRef })?.name ?? null) : null;
    // When the map value type is itself a oneOf/anyOf, surface it directly as a "(one of)"
    // row rather than nesting: (any key) → type → (one of).
    const apVariants = ap.oneOf ?? ap.anyOf ?? null;
    if (apVariants) {
      return renderOneOfBlock(apVariants, ap.discriminator?.propertyName ?? null, depth, rawSchemas, fileMap, refName, fieldPath, about);
    }
    const typeLabel = refName ?? typeStr(ap);
    const innerSchema = ap.type === 'object' || ap.properties || ap.allOf ? ap : null;
    const innerRaw    = refName ? (rawSchemas?.[refName] ?? null) : null;
    const innerHtml   = innerSchema ? renderProps(innerSchema, depth + 1, rawSchemas, innerRaw, fileMap, fieldPath, about) : '';
    // Simple scalar map — no meaningful inner content, show as flat note
    if (!innerHtml) {
      return `<div style="padding:7px 0;display:flex;align-items:baseline;gap:6px;">
        <span style="font-family:var(--font-mono);font-size:var(--code-sm);color:#aaa;">{ [key: string]:</span>
        <span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.midBlue};background:${COLORS.paleBlue};border:1px solid ${COLORS.lightBlue};border-radius:4px;padding:1px 6px;">${esc(typeLabel)}</span>
        <span style="font-family:var(--font-mono);font-size:var(--code-sm);color:#aaa;">}</span>
      </div>`;
    }
    return `<div style="padding:7px 0;">
      <details>
        <summary style="list-style:none;cursor:pointer;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">
          <span class="chevron" style="font-size:var(--text-xs);color:#aaa;flex-shrink:0;margin-top:2px;">&#x25B6;</span>
          <span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:#aaa;">* (any key)</span>
          <span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.midBlue};background:${COLORS.paleBlue};border:1px solid ${COLORS.lightBlue};border-radius:4px;padding:1px 6px;">${esc(typeLabel)}</span>
        </summary>
        <div class="nested">${innerHtml}</div>
      </details>
    </div>`;
  })();

  if (additionalPropsHtml) return unnamed(additionalPropsHtml);

  return Object.entries(props).filter(([, prop]) => prop && typeof prop === 'object').map(([name, prop]) => {

    const isReq    = reqs.has(name);
    const desc     = prop.description ?? '';
    const rawProp  = rawProps[name] ?? null;
    const named    = rawSchemas ? namedPropRef(rawProp) : null;

    // Its values, when it allows a fixed set, as the pages read every such
    // schema (lib/dereference.js), or a list's items'; a `const` is the one
    // value it may have.
    const isArrayProp = prop.type === 'array';
    const valued = isArrayProp && prop.items?.enum ? prop.items : prop;
    const listed = valued.enum ?? (prop.const !== undefined ? [prop.const] : null);
    // What it holds, folded under it: a named object's fields, or an inline
    // object's. A named value, such as an enum, is a field like any other, its
    // schema's name after its kind.
    const objectLike = (each) => !listed && Boolean(each && (each.type === 'object' || each.properties || each.allOf || each.oneOf || each.anyOf));
    const namedObject = named && objectLike(named.isArray ? prop.items : prop) ? named : null;
    const inner = namedObject ? (namedObject.isArray ? prop.items : prop)
      : objectLike(prop) ? prop
      : isArrayProp && objectLike(prop.items) ? prop.items : null;
    const propPath = fieldPath ? `${fieldPath}.${name}` : name;
    // Pagination list wrappers use `items` as their payload property; the data dict
    // path skips this level (application.id, not application.items[].id).
    const isListItems = isArrayProp && name === 'items';
    const innerPath = isListItems ? fieldPath : (isArrayProp ? `${propPath}[]` : propPath);
    const children = inner
      ? renderProps(inner, depth + 1, rawSchemas, namedObject ? rawSchemas?.[namedObject.name] ?? null : null, fileMap, innerPath, about)
      : '';
    const type = namedObject ? (namedObject.isArray ? `array[${namedObject.name}]` : namedObject.name) : typeStr(prop);
    const detail = namedObject ? '' : [prop.format, named?.name].filter(Boolean).join(' · ');

    // What each value means: as the contract says beside it, else as the
    // contract its values come from does, a state's or a registry entry's.
    const meanings = new Map(Object.entries(valued[MEANINGS] ?? {}));
    for (const [value, meaning] of sourceMeanings(prop['x-enum-source'], about)) if (!meanings.has(value)) meanings.set(value, meaning);
    const { first, rest } = splitFirstSentence(desc);

    const dataDictPath = (about.validPaths && !about.validPaths.has(innerPath)) ? null : innerPath;
    const nameHtml = (about.dataDictHref && dataDictPath)
      ? fieldNameLink(name, `${about.dataDictHref}#field-${encodeURIComponent(dataDictPath)}`)
      : `<span style="font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.text};">${esc(name)}</span>`;
    const head = [
      nameHtml,
      fieldType(type, detail),
      inner ? childPreview(inner) : '',
      isReq ? REQUIRED : '',
      prop.readOnly ? '<span class="ftag">read-only</span>' : '',
      prop.writeOnly ? '<span class="ftag">write-only</span>' : '',
    ].join('');
    // Opened: the rest of its description, its values, what it holds and its annotations.
    const opened = [
      rest ? `<div class="fdesc">${inlineMd(rest)}</div>` : '',
      listed ? `${renderEnumValues(listed, meanings)}${valuesFrom(prop['x-enum-source'], about)}` : '',
      children.trim() ? `<div class="nested">${children}</div>` : '',
      annotationsUnder(about.annotations, 'schema', innerPath, about.show),
    ].join('');
    // On a resource's own list of its fields, each row is a place a link can go to.
    return { name, html: fieldRow({ head, first, opened, id: about.anchored ? fieldAnchor(innerPath) : '' }) };
  });
}

/**
 * What each value means when another contract keeps them (x-enum-source): a
 * state machine's states, or a registry's entries, each by the first sentence
 * of its description.
 *
 * @returns {Map<string, string>}
 */
function sourceMeanings(source, about) {
  if (!source) return new Map();
  const first = (text) => splitFirstSentence(text).first;
  if (typeof source === 'object' && source.registry) {
    const registry = allRegistries.get(`${about.domain}/${source.registry}`);
    return new Map([...(registry?.entries ?? [])].filter(([, entry]) => entry?.description).map(([id, entry]) => [id, first(entry.description)]));
  }
  const machine = typeof source === 'object' && source.machine ? smIndex.machineOf(about.domain, source.machine)?.machine : about.machine;
  return new Map((machine?.states ?? []).filter((state) => state.description).map((state) => [state.id, first(state.description)]));
}

/**
 * Where a field's values come from, after them, when another contract keeps
 * them (x-enum-source): a state machine's states, on this page, or a
 * registry's entries, on its page.
 */
function valuesFrom(source, about) {
  if (source?.machine && about.statesHref) return ` <a class="values-from" href="${esc(about.statesHref)}">States</a>`;
  if (source?.registry) return ` <a class="values-from" href="${esc(registryPageHref(source.registry, about.domain, '.'))}">The ${esc(source.registry)} registry</a>`;
  return '';
}

/** Derive the data dictionary root path prefix from a component schema name.
 *  Strips common write-variant suffixes so "ApplicationCreate" → "application",
 *  matching the path prefix used in the field inventory. */

function renderSchema(schema, rawSchemas = null, rawSchema = null, fileMap = null, rootPrefix = '', about = {}) {
  if (!schema || typeof schema !== 'object') return '';

  if (schema.type === 'array' && schema.items) {
    const itemsBody = renderProps(schema.items, 0, rawSchemas, rawSchema, fileMap, rootPrefix, about);
    const itemsDesc = itemsBody.trim()
      ? `<div style="font-size:var(--text-xs);font-weight:700;letter-spacing:0.04em;color:#888;padding:5px 12px;background:#fafafa;border-bottom:1px solid #f0f0f0;">Array items:</div>${itemsBody}`
      : typeBadge(typeStr(schema));
    return itemsDesc;
  }

  const body = renderProps(schema, 0, rawSchemas, rawSchema, fileMap, rootPrefix, about);
  if (body.trim()) return body;
  return `<div style="padding:8px 12px;">${typeBadge(typeStr(schema))}</div>`;
}

// ── Schema link helpers ───────────────────────────────────────────────────

/** Extract the schema name from a local $ref, or null if not a local component schema ref. */
function localRef(obj) {
  const ref = obj?.['$ref'] ?? obj?.schema?.['$ref'] ?? obj?.content?.['application/json']?.schema?.['$ref'];
  if (typeof ref === 'string' && ref.startsWith('#/components/schemas/')) {
    return ref.slice('#/components/schemas/'.length);
  }
  return null;
}

/** Extract the parameter name from a $ref pointing to a named parameter, or null.
 *  Handles both internal (#/components/parameters/Name) and external file refs
 *  (./components/parameters.yaml#/Name) since the built spec uses both. */
function localParamRef(rawParam) {
  const ref = rawParam?.['$ref'];
  if (typeof ref !== 'string') return null;
  // Internal: #/components/parameters/Name
  if (ref.startsWith('#/components/parameters/')) return ref.slice('#/components/parameters/'.length);
  // External file: ./components/parameters.yaml#/Name  or  ../components/parameters.yaml#/Name
  const fileMatch = ref.match(/parameters\.yaml#\/(.+)$/);
  if (fileMatch) return fileMatch[1];
  return null;
}

/** Extract the response name from a $ref pointing to a named shared response, or null. */
function localResponseRef(rawResponse) {
  const ref = rawResponse?.['$ref'];
  if (typeof ref !== 'string') return null;
  if (ref.startsWith('#/components/responses/')) return ref.slice('#/components/responses/'.length);
  const fileMatch = ref.match(/responses\.yaml#\/(.+)$/);
  if (fileMatch) return fileMatch[1];
  return null;
}

const CHIP_STYLE = `display:inline-flex;align-items:center;gap:4px;font-family:var(--font-mono);font-size:var(--code-sm);font-weight:600;color:${COLORS.midBlue};background:${COLORS.paleBlue};border:1px solid ${COLORS.lightBlue};border-radius:4px;padding:2px 8px;text-decoration:none;cursor:pointer;`;

function responseLink(name, eid = '') {
  return eid
    ? expandChip(esc(name), eid, CHIP_STYLE)
    : `<a href="#response-${esc(name)}" style="${CHIP_STYLE}"><span class="chip-arrow" style="font-size:var(--text-xs);opacity:0.7;">&#x25B6;</span> ${esc(name)}</a>`;
}

// ── Parameter table ───────────────────────────────────────────────────────

// paramNameByKey: Map of "name:in" → component parameter name, built per spec in buildDomainPage.
const PARAM_GROUPS = [['path', 'Path parameters'], ['query', 'Query parameters'], ['header', 'Headers'], ['cookie', 'Cookies']];

/**
 * Parameters as a list, grouped by where each goes, as most API docs show
 * them: name, type and whether it's required on one line, the description
 * beneath. A long description shows its first paragraph, with the rest a
 * click away. A note for a parameter, by its name, follows its description.
 */
/**
 * A description's first paragraph, and the rest behind More, so a long one
 * doesn't push what follows out of sight: `{ first, more }`, each HTML, either
 * empty.
 *
 * @param {string|undefined} description - Markdown
 */
function firstThenMore(description) {
  const [first, ...rest] = (description ?? '').trim().split(/\n\s*\n/);
  return {
    first: first ? renderMarkdown(first) : '',
    more: rest.length ? restHtml(first, rest.join('\n\n'), renderMarkdown(rest.join('\n\n'))) : '',
  };
}

/** A path that breaks only after a slash when it wraps: /registry/<wbr>platform/<wbr>problems. */
const wrappedPath = (path) => path.split('/').map((segment) => `<span>${esc(segment)}</span>`).join('/<wbr>');

/** Where a parameter the page fills in keeps its value, on the page's copy of the operation. */
const FIXED = 'x-explorer-value';

function renderParams(params, paramNameByKey = new Map(), rawParams = []) {
  if (!params?.length) return '';

  const item = (p, i) => {
    if (!p || typeof p !== 'object') return '';
    const rawP    = rawParams[i];
    const refName = localRef(rawP);
    const schema  = p.schema ?? {};
    // A named schema by its name; the page has no section to link it to.
    const type    = refName ? `<span class="schema-name">${esc(refName)}</span>` : fieldType(typeStr(schema), schema.format);
    const { first, more } = firstThenMore(p.description);
    // A value the page fills in, as a registry's page does its domain and type: beside its name, and in Try it.
    const fixed = p[FIXED];
    return `<div class="param" data-param="${esc(p.name ?? '')}" data-in="${esc(p.in ?? '')}"${p.required ? ' data-required' : ''}${fixed !== undefined ? ` data-value="${esc(fixed)}"` : ''}>
      <div class="field-head">
        <code class="fname">${esc(p.name ?? '')}</code>${fixed !== undefined ? ` <code class="param-value">${esc(fixed)}</code>` : ''}
        ${type}
        ${p.required ? REQUIRED : ''}
      </div>
      ${first ? `<div class="fdesc">${first}</div>` : ''}
      ${more}
      ${renderEnumValues(schema.enum)}
    </div>`;
  };

  const indexed = params.map((p, i) => [p, i]);
  return PARAM_GROUPS.map(([where, label]) => {
    const group = indexed.filter(([p]) => p?.in === where);
    if (!group.length) return '';
    return `<div class="op-section params-section">
      <h4 class="op-h">${label}</h4>
      ${group.map(([p, i]) => item(p, i)).join('')}
    </div>`;
  }).join('');
}

// ── Request body ──────────────────────────────────────────────────────────

/** The schema a success answers with, by name: the first 2xx response's. Null when it has none. */
function returnsName(rawResponses = {}) {
  const [, raw] = Object.entries(rawResponses).find(([status]) => /^2/.test(status)) ?? [];
  return raw ? (localRef(raw) ?? localResponseRef(raw)) : null;
}

function renderRequestBody(reqBody, rawReqBody, rawSchemas = null, fileMap = null, about = {}, domainSlug = '', prefixOf = () => null, returns = null) {
  if (!reqBody) return '';
  const content    = reqBody.content ?? {};
  const mediaType  = content['application/json'] ?? Object.values(content)[0] ?? {};
  const schema     = mediaType.schema;
  if (!schema) return '';

  const refName = localRef(rawReqBody);
  const type = Object.keys(content)[0] ?? 'application/json';
  const fields = refName
    ? renderSchema(schema, rawSchemas, rawSchemas?.[refName] ?? null, fileMap, prefixOf(refName) ?? domainSlug, about)
    : renderSchema(schema, rawSchemas, null, fileMap, domainSlug, about);

  return `<div class="op-section request-body-section">
    <h4 class="op-h">Body
      ${refName ? `<span class="schema-name">${esc(refName)}</span>` : ''}
      ${refName && returns ? `<span class="returns">→</span> ${returnsHtml(returns, rawSchemas, about.domain)}` : ''}
      <span class="pill">${esc(type)}</span>
      ${reqBody.required ? REQUIRED : ''}
    </h4>
    <div class="body-fields">${fields}</div>
  </div>`;
}
// ── Response section ──────────────────────────────────────────────────────

/**
 * What a success answers with, by name, linked to that record's fields when
 * it has a page: "Session", or "a list of Session" for a list of them.
 *
 * @param {string} name - The response's schema, as the contract names it
 * @param {object|null} rawSchemas - The contract's own components.schemas
 */
function returnsHtml(name, rawSchemas, domain) {
  const item = localRef(listItemOf(rawSchemas?.[name]));
  const shown = item ?? name;
  const page = recordPageOf(domain, shown);
  // One look for a schema's name, linked or not.
  const named = page ? `<a class="schema-name" href="${page}.html#fields">${esc(shown)}</a>` : `<span class="schema-name">${esc(shown)}</span>`;
  return item ? `a list of ${named}` : named;
}

/**
 * The codes an error response can carry: the values its body narrows `code`
 * to (the parts that list codes of their own, not the error schema's whole
 * list, which comes from the problems registry). Under allOf a code must be
 * allowed by every one. A response that doesn't narrow it lists none.
 *
 * @param {object|undefined} schema - The response body's schema
 * @returns {string[]}
 */
function errorCodes(schema) {
  const parts = schema?.allOf ?? [schema];
  const lists = parts.map((part) => part?.properties?.code)
    .filter((code) => Array.isArray(code?.enum) && !code['x-enum-source'])
    .map((code) => code.enum);
  return lists.length ? lists.reduce((kept, list) => kept.filter((code) => list.includes(code))) : [];
}

function renderResponses(responses, rawResponses = {}, about = {}, rawSchemas = null) {
  if (!responses || !Object.keys(responses).length) return '';
  // A line each: its status and what it means; a success, the record it
  // returns, linked to that record's fields rather than listing them again;
  // an error, the codes it can carry; and the example answer the contract
  // gives, folded under it.
  const rows = Object.entries(responses).filter(([, resp]) => resp).map(([status, resp]) => {
    const n = parseInt(status, 10);
    const kind = n >= 200 && n < 300 ? 'ok' : n >= 400 ? 'bad' : 'other';
    const media = resp.content?.['application/json'] ?? Object.values(resp.content ?? {})[0] ?? {};
    const name = localResponseRef(rawResponses[status]) ? null : localRef(rawResponses[status]);
    const returns = kind === 'ok' && name ? ` Returns ${returnsHtml(name, rawSchemas, about.domain)}.` : '';
    const example = media.example ?? Object.values(media.examples ?? {})[0]?.value;
    const codes = kind === 'bad' ? errorCodes(media.schema) : [];
    const codesHtml = codes.length
      ? `<dl class="resp-codes">${codes.map((code) => `<dt>${about.problemHref ? `<a href="${about.problemHref(code)}"><code>${esc(code)}</code></a>` : `<code>${esc(code)}</code>`}</dt><dd>${inlineMd(problems[code]?.description ?? '')}</dd>`).join('')}</dl>`
      : '';
    return fieldRow({
      head: `<span class="resp-status resp-${kind}">${esc(status)}</span>`,
      line: `${inlineMd(splitFirstSentence(resp.description ?? '').first)}${returns}`,
      opened: `${codesHtml}${example !== undefined ? `<pre class="resp-example">${esc(JSON.stringify(example, null, 2))}</pre>` : ''}`,
    });
  }).join('');
  return `<div class="op-section responses-section">
    <h4 class="op-h">Responses</h4>
    <div class="resp-list">${rows}</div>
  </div>`;
}

// ── Endpoint block ────────────────────────────────────────────────────────

/** The element id an operation's card has, for links and the sidebar. */
/**
 * One row of a list in a panel, as the API reference lays out calls and
 * events: one line, what it is on the left and what it does on the right,
 * that opens to the docs and, beside them, the side column, where Send and
 * the documented answers go (try-it/send-panel.js).
 *
 * @param {object} card
 * @param {string} card.id - The element id, for links and the sidebar
 * @param {string} [card.className] - More classes for the card
 * @param {string} [card.attrs] - More attributes, starting with a space
 * @param {string} card.lineHtml - What names it, on the left
 * @param {string} [card.nameHtml] - On the right, such as its summary
 * @param {string} [card.idHtml] - First when it's open, such as its operationId
 * @param {string} [card.badgesHtml] - Tags after what names it, such as action
 * @param {string} card.docsHtml
 * @param {string} [card.sideHtml]
 * @param {boolean} [card.open] - Open from the start
 */
function operationCard({ id, className = '', attrs = '', lineHtml, nameHtml = '', idHtml = '', badgesHtml = '', docsHtml, sideHtml = '', open = false }) {
  return `<div id="${id}" class="content-item op-card${className ? ` ${className}` : ''}"${attrs}>
  <details${open ? ' open' : ''}>
    <summary class="op-row">
      <span class="op-line"><span class="chevron">▶</span>${lineHtml}${badgesHtml}</span>
      ${nameHtml}
    </summary>
    <div class="op-body">
      <div class="op-docs">
        ${idHtml ? `<p class="op-idline">${idHtml}</p>` : ''}
        ${docsHtml}
      </div>
      <aside class="op-side">${sideHtml}</aside>
    </div>
  </details>
</div>`;
}

function endpointId(method, path) {
  return `op-${method}-${path.replace(/\//g, '-').replace(/[{}]/g, '').replace(/--+/g, '-').replace(/^-|-$/g, '')}`;
}

function renderEndpoint(path, method, op, rawOp = {}, paramNameByKey = new Map(), rawSchemas = null, fileMap = null, about = {}, domainSlug = '', prefixOf = () => null, tryFile = null) {
  const id       = endpointId(method, path);
  const params   = op.parameters ?? [];
  // All of it: the call is opened to read it.
  const descHtml = op.description
    ? `<div class="op-desc">${renderMarkdown(op.description)}</div>`
    : '';

  // What a success answers with: beside the body's name when there's a
  // named body (ApplicationCreate → Application), else a line of its own.
  const returns = returnsName(rawOp?.responses ?? {});
  const returnsLine = returns && !localRef(rawOp?.requestBody)
    ? `<div class="op-returns">Returns ${returnsHtml(returns, rawSchemas, about.domain)}</div>` : '';

  const rel = relIndex.get(`${method.toLowerCase()}:${path}`);
  const relBadge = (() => {
    if (!rel) return '';
    if (rel.type === 'state-machine-action' && rel.resource) {
      return `<span class="tag" title="One of the record's actions: what it does is below.">action</span>`;
    }
    if (rel.type === 'ruleset') return `<a class="tag" href="${esc(rulesDocsHref(rel.domain, rel.id))}">rules: ${esc(rel.id)}</a>`;
    if (rel.type === 'external') {
      return '<span class="tag" title="Handled by an outside service. The mock returns a stub unless the site routes it elsewhere.">external</span>';
    }
    if (rel.type === 'composition') return `<span class="tag" title="Composition: ${esc(rel.id)}">composition</span>`;
    return '';
  })();

  // Where Send fills in a Try it panel, once the mock has loaded.
  const tryAttrs = tryFile && op.operationId ? ` data-try-op="${esc(op.operationId)}" data-try-file="${esc(tryFile)}"` : '';
  return operationCard({
    id,
    className: `op-${esc(method.toLowerCase())}`,
    attrs: tryAttrs,
    lineHtml: `${methodBadge(method)}
        <code class="op-path">${wrappedPath(path)}</code>`,
    nameHtml: op.summary ? `<span class="op-name">${esc(op.summary)}</span>` : '',
    idHtml: op.operationId ? `<code class="op-id" title="operationId">${esc(op.operationId)}</code>` : '',
    badgesHtml: `${op.deprecated ? '<span class="tag">deprecated</span>' : ''}${relBadge}`,
    docsHtml: `${descHtml}
        ${returnsLine}
        ${renderParams(params, paramNameByKey, rawOp?.parameters ?? [])}
        ${renderRequestBody(op.requestBody, rawOp?.requestBody, rawSchemas, fileMap, about, domainSlug, prefixOf, returns)}
        ${actionDoes(rel, about)}
        ${op.operationId ? guidesMarker(op.operationId) : ''}`,
    sideHtml: `${renderCodeSamples(op['x-codeSamples'])}
        ${renderResponses(op.responses, rawOp?.responses ?? {}, about, rawSchemas)}`,
  });
}

// ── What a state machine does ─────────────────────────────────────────────

const lowerCamel = (name) => String(name).replace(/^./, (c) => c.toLowerCase());

/**
 * What an action or a subscription does, in words: the state it moves the
 * record from and to, what refuses it, and its steps, each call linked to the
 * operation it calls and each event to its row.
 *
 * @param {object} item - A normalized action or subscription
 * @param {{ machine: object, view: object }} found - Its machine, and its domain's machines (stateMachineIndex)
 */
function doesHtml(item, { machine, view }, domain) {
  const noun = words(machine.object);
  const guards = (item.guards ?? []).flatMap((guard) => guard.conditions ?? [])
    .map((id) => machine.guards?.find((g) => g.id === id)?.description?.trim().replace(/\.$/, '') ?? id);
  const actors = (item.guards ?? []).flatMap((guard) => guard.actors ?? []);
  const from = [item.transition?.from ?? []].flat();
  const lines = [
    item.transition?.to ? `<p class="does-line">Moves the ${esc(noun)}${from.length ? ` from ${orList(from.map(esc))}` : ''} to <b>${esc(item.transition.to)}</b>.</p>` : '',
    guards.length ? `<p class="does-line">Refused unless ${guards.map((guard) => inlineMd(guard)).join('; and ')}.</p>` : '',
    actors.length ? `<p class="does-line">Only for ${actors.map(esc).join(', ')}.</p>` : '',
  ].join('');
  // The steps folded under the lines above, as a long description's rest is.
  const count = item.steps?.length ?? 0;
  const steps = count
    ? `<details class="more"><summary>${count} step${count === 1 ? '' : 's'}</summary>${stepsHtml(item.steps, {
      procedures: [...(machine.procedures ?? []), ...(view.procedures ?? [])],
      callTarget: smIndex.targetOf,
      eventHref: eventRowHref,
      noun,
      domain,
    })}</details>`
    : '';
  return `${lines}${steps}`;
}

/** An action operation's "What it does", with the action's annotations. */
function actionDoes(rel, about) {
  if (rel?.type !== 'state-machine-action') return '';
  const found = smIndex.machineOf(rel.domain, rel.resource);
  const action = found?.machine.actions?.find((a) => a.id === rel.id);
  if (!action) return '';
  return `<div class="op-section does-section"><h4 class="op-h">What it does</h4>${doesHtml(action, found, rel.domain)}</div>
    ${annotationsUnder(about.annotations, 'operations', `${lowerCamel(found.machine.object)}.${action.id}`, about.show)}`;
}

// ── Domain page ───────────────────────────────────────────────────────────

const SCHEMA_SUFFIXES = ['List', 'Create', 'Update', 'Writable'];

/**
 * What a domain's data dictionary holds, read from its field inventory: the
 * field paths it has an entry for, and where each schema sits in them.
 *
 * Links used to be built from schema names alone — `Decision` linked as
 * `decision.id`, though the dictionary has it as `determination.decisions[].id`,
 * and a list's `total` linked too — so most of them led nowhere. The inventory
 * is what the dictionary page is built from, so it is the authority on both.
 *
 * @returns {{ fields: Set<string>|null, prefixOf: (schemaName: string) => string|null }}
 */
function readDictionary(inventoryPath) {
  if (!existsSync(inventoryPath)) return { fields: null, prefixOf: () => null };

  const fields = new Set();
  const prefixes = new Map();
  let section = null;
  let sectionSeen = true;
  for (const line of readFileSync(inventoryPath, 'utf8').split('\n')) {
    const header = line.match(/^# ── (\w+) /);
    if (header) { section = header[1]; sectionSeen = false; continue; }
    const entry = line.match(/^([a-z][^:]*): \{ type: (?:list\()?([A-Z]\w*)?/);
    if (!entry) continue;
    const [, path, typeName] = entry;
    fields.add(path);
    if (typeName && !prefixes.has(typeName)) prefixes.set(typeName, path);
    // A root resource's section has no entry naming its type; its fields start
    // with the resource's own name.
    if (!sectionSeen) {
      sectionSeen = true;
      if (!prefixes.has(section)) prefixes.set(section, typeName === section ? path : path.split('.')[0]);
    }
  }

  const prefixOf = (name) => {
    if (prefixes.has(name)) return prefixes.get(name);
    const suffix = SCHEMA_SUFFIXES.find((s) => name.endsWith(s) && prefixes.has(name.slice(0, -s.length)));
    return suffix ? prefixes.get(name.slice(0, -suffix.length)) : null;
  };
  return { fields, prefixOf };
}

/**
 * A domain's operations, each with the document it's in and its resource, and
 * the name each parameter has among its documents' components.
 *
 * @param {Array<{ spec: object, raw: object }>} entries - Its documents
 * @returns {{ allOps: object[], paramNameByKey: Map<string, string> }}
 */
function domainOperations(entries) {
  // Merge spec-local and shared (external file) component parameters.
  // sharedParams covers SearchQueryParam, LimitParam, OffsetParam, SortParam which
  // are referenced via ./components/parameters.yaml#/Name and never bundled into components.parameters.
  const allComponentParams = { ...sharedParams, ...Object.assign({}, ...entries.map((e) => e.spec.components?.parameters ?? {})) };

  // Reverse map: "name:in" → component parameter name.
  const paramNameByKey = new Map();
  for (const [pName, pDef] of Object.entries(allComponentParams)) {
    if (pDef?.name && pDef?.in) paramNameByKey.set(`${pDef.name}:${pDef.in}`, pName);
  }

  // Every operation, with the document it's in and its resource.
  const allOps = [];
  for (const entry of entries) {
    const { spec, raw } = entry;
    for (const [path, pathItem] of Object.entries(spec.paths ?? {})) {
      if (!pathItem || typeof pathItem !== 'object') continue;
      // Path-level parameters inherited by all operations
      const pathParams = pathItem.parameters ?? [];

      for (const method of HTTP_METHODS) {
        const op = pathItem[method];
        if (!op) continue;

        // Merge path-level params (op params override by name)
        const opParams  = op.parameters ?? [];
        const nameInSet = new Set(opParams.map(p => `${p.name}:${p.in}`));
        const merged    = [
          ...pathParams.filter(p => !nameInSet.has(`${p.name}:${p.in}`)),
          ...opParams,
        ];

        // Raw (pre-dereference) operation — used to detect local $ref links.
        // Merge raw path-level + op-level params in the same order as the dereferenced merge.
        const rawPathItem  = raw?.paths?.[path] ?? {};
        const rawOpBase    = rawPathItem[method] ?? {};
        const rawPathParams = rawPathItem.parameters ?? [];
        const rawOpParams   = rawOpBase.parameters ?? [];
        const rawOpNames   = new Set(rawOpParams.map(p => localParamRef(p) ?? p?.name));
        const rawMerged    = [
          ...rawPathParams.filter(p => !rawOpNames.has(localParamRef(p) ?? p?.name)),
          ...rawOpParams,
        ];

        allOps.push({ path, method, op: { ...op, parameters: merged }, rawOp: { ...rawOpBase, parameters: rawMerged }, entry, resource: resourceOf(op, path) });
      }
    }
  }
  return { allOps, paramNameByKey };
}

/**
 * A domain's API reference: a page for each of its resources and registries,
 * and its APIs' page, which lists the resources under each API's header. Its
 * own API's documents and any API declared within it are here, each operation
 * sent from the document that declares it; an adapter's aren't (documented,
 * api-pages.js).
 *
 * @param {string} domain
 * @param {Array<{ slug: string, spec: object, raw: object, fileMap: Map, doc: object|null }>} entries - Its documents
 * @returns {{ file: string, html: string }[]}
 */
function buildDomainPages(domain, entries, registryCalls) {
  // The domain's own API first, then any declared within it.
  const rank = (e) => (e.doc?.api ? 1 : 0);
  entries = [...entries].sort((a, b) => rank(a) - rank(b));
  const slug = domain;
  // Only where there is one to link to. A data dictionary is built from a
  // domain's annotations, so a domain with none gets no page — and every
  // field on this page pointed into it regardless, which is hundreds of
  // dead links per domain. Data dictionaries are built before this tool, so
  // the answer is on disk by now.
  const dataDictFile = resolve(contentDir, 'data-dictionaries', `${domain}.html`);
  const dataDictHref = existsSync(dataDictFile) ? `../data-dictionaries/${domain}.html` : null;
  const dictionary = readDictionary(resolve(contentDir, 'data-dictionaries', `${domain}-field-inventory.yaml`));
  // What the page says about each field: its entry in the data dictionary and its annotations.
  // Only the annotation fields the settings show (annotations), when they name some.
  // A record's fields' paths start with its prefix in the dictionary: session.subjectType.
  const about = { domain, dataDictHref, validPaths: dictionary.fields, annotations: loadAnnotations(domain, docsByPath), show: shownAnnotation, prefixOf: (name) => dictionary.prefixOf(name) ?? slug,
    // Where an error's code links to: its entry on the platform's problems registry page.
    problemHref: Object.keys(problems).length ? (code) => `${registryPageHref('problems', PLATFORM, '.')}#${registryEntryAnchor(code)}` : null };

  const { allOps, paramNameByKey } = domainOperations(entries);

  // Each resource, a page, with its operations from whichever of the domain's
  // APIs have them: a resource is its domain's, so two APIs that tag
  // operations alike share its page. Under the API its first operation is in,
  // in the order the operations come.
  const tagAbout = (name) => entries.flatMap((e) => e.spec.tags ?? []).find((t) => t.name === name)?.description ?? '';
  // But the ones the menu hides (DOMAIN/resources/NAME), and an API with none left.
  const hidden = hiddenResources(config);
  const resources = [...new Set(allOps.map((op) => op.resource))].map((name) => {
    const ops = allOps.filter((op) => op.resource === name);
    return { name, about: tagAbout(name), page: resourcePage(domain, name), ops, entry: ops[0].entry };
  }).filter((resource) => !isHiddenResource(hidden, domainName(domain), resource.page.slice(`${domainName(domain)}-`.length)));
  const apis = entries.map((entry, i) => ({ entry, i, resources: resources.filter((r) => r.entry === entry) }))
    .filter((api) => api.resources.length);
  const apiTitle = (api) => api.entry.spec.info?.title ?? titleCase(domain);

  // Its registries, each a page listed with its resources.
  const registries = [...allRegistries.values()].filter((registry) => domainName(registry.domain) === domainName(domain))
    .sort((a, b) => a.type.localeCompare(b.type))
    .map((registry) => ({ name: titleCase(registry.type), registry, page: registryPage(registry.domain, registry.type) }));

  // An API's header: its name, version and base URL, and what it's for.
  const apiMeta = (api) => {
    const { version } = api.entry.spec.info ?? {};
    // A server still written as an environment's variable, such as ${TRANSCRIPTION_URL}, is
    // filled in at release, so each operation shows the one it calls instead.
    const server = api.entry.spec.servers?.map((each) => each.url).find((url) => url && !url.includes('${'));
    return [version && `Version ${esc(version)}`, server && `Base URL <code>${esc(server)}</code>`].filter(Boolean).join(' · ');
  };
  // Its pages are in the site's menu, under Resources (site-menu.js), so a page has no menu of its own.
  const page = ({ title, main }) => {
    const html = twoColumnPage({
      title: `${projectName} \u2014 ${esc(title)}`,
      breadcrumbs: [],
      headerHtml: '',
      navHtml: '',
      mainHtml: main,
      navWidth: 260,
      navSearch: true,
      extraStyle: `${OPERATION_STYLE}${API_STYLE}${ANNOTATION_CSS}${STEPS_CSS}`,
    });
    // Each operation is marked (data-try-op) for the portal to add Try it to (lib/operation-page.js, addTryIt).
    return html.replace('</body>', () => `<script>${OPERATION_SCRIPT}</script>\n</body>`);
  };

  // Its resources, as the site's menu lists them under Resources (site-menu.js), in
  // alphabetical order, then its registries, under Registries, as the Registries API
  // serves them, at /registry/DOMAIN/TYPE: the platform's under that API's own page,
  // another domain's under a fold of that name.
  const listed = (r) => ({ label: r.name, page: `api-reference/${r.page}.html` });
  const byLabel = (a, b) => a.label.localeCompare(b.label);
  const items = resources.map(listed).sort(byLabel);
  // The resource the Registries API's calls are in: its page, with the registries under it.
  const registriesApi = items.find((item) => registryCalls.ops.some((call) => domainName(call.entry.domain) === domainName(domain) && call.resource === item.label));
  const listing = registries.length
    ? [...items.filter((item) => item !== registriesApi), { ...(registriesApi ?? { label: REGISTRIES }), children: registries.map(listed).sort(byLabel) }]
    : items;
  const pages = [{ file: `${domain}.json`, html: JSON.stringify(listing) }];

  for (const api of apis) {
    for (const r of api.resources) {
      const { entry } = r;
      const rawSchemas = entry.raw?.components?.schemas ?? null;
      const fileMap = entry.fileMap ?? new Map();
      const record = recordOf(r.ops.filter((op) => op.entry === entry));
      const found = record ? smIndex.machineOf(domain, record.name) : null;
      const states = found ? statesHtml(found, record, about) : '';
      const fields = record
        ? renderSchema(record.schema, rawSchemas, rawSchemas?.[record.name] ?? null, fileMap, dictionary.prefixOf(record.name) ?? slug, { ...about, statesHref: states ? '#states' : null, machine: found?.machine ?? null, anchored: true })
        : '';
      const events = record ? eventsHtml(domain, r, record, found) : { html: '', count: 0 };
      // Each operation from the document that declares it.
      const calls = r.ops.map(({ path, method, op, rawOp, entry: from }) => renderEndpoint(path, method, op, rawOp, paramNameByKey,
        from.raw?.components?.schemas ?? null, from.fileMap ?? new Map(), about, slug, dictionary.prefixOf, from.doc ? from.doc.relativePath : null)).join('');

      // The APIs its operations are in, each with its version and base URL.
      const inApis = apis.filter((each) => r.ops.some((op) => op.entry === each.entry));
      const main = `<div class="resource">
        <header class="api-header">
          ${r.about ? `<div class="api-about">${renderMarkdown(r.about)}</div>` : ''}
          ${inApis.map((each) => `<p class="api-meta">${esc(apiTitle(each))}${apiMeta(each) ? ` · ${apiMeta(each)}` : ''}</p>`).join('')}
        </header>
        ${states}
        <h2 class="resource-h" id="calls">Calls</h2>
        <div class="rows">${calls}</div>
        ${fields ? `<h2 class="resource-h" id="fields">${esc(singularTitle(r.name))} Fields</h2><div class="resource-fields body-fields" ${nameColumn(Object.keys(fieldsOf(record.schema)), fields)}>${fields}</div>` : ''}
        ${events.html ? `<h2 class="resource-h" id="events">Events</h2><div class="rows">${events.html}</div>` : ''}
      </div>`;
      pages.push({ file: `${r.page}.html`, html: page({ title: r.name, main }) });
    }
  }
  for (const r of registries) {
    pages.push({ file: `${r.page}.html`, html: page({ title: r.name, main: registryHtml(r, about, registryCalls) }) });
  }
  return pages;
}

/**
 * A registry's page, as any resource's: which fields take their values from
 * it, its calls, the Registries API's with its domain and type filled in, with
 * Try it; an entry's fields, the API's and those its registry's schema adds;
 * then its entries, a line each that opens to the rest of its description and
 * its annotations, where each value links to.
 */
function registryHtml({ registry }, about, registryCalls) {
  // In alphabetical order, by id.
  const entries = [...registry.entries].sort(([a], [b]) => a.localeCompare(b));
  const users = registryUsers(registry);
  const fields = [...new Set(users.map((user) => user.field))];
  const records = [...new Set(users.map((user) => user.record))];
  const lede = users.length
    ? `The registry of allowed values for ${fields.map((f) => `<code>${esc(f)}</code>`).join(' and ')} on ${records.map((record) => {
      const page = recordPageOf(registry.domain, record);
      const field = users.find((user) => user.record === record).field;
      return page ? `<a href="${page}.html#${fieldAnchor(`${about.prefixOf(record)}.${field}`)}">${esc(sentenceCase(resourceNames.get(page) ?? record).toLowerCase())}</a>` : esc(record);
    }).join(' and ')}.`
    : '';
  // Its id and description, which every entry has, as columns; any other field
  // it has, declared by its registry's schema or not, listed in a third.
  const others = ([, entry]) => Object.entries(entry ?? {}).filter(([name]) => name !== 'description').sort(([a], [b]) => a.localeCompare(b));
  const anyOthers = entries.some((each) => others(each).length);
  const value = (field) => {
    // A URL, such as a problem's type, which names a problem rather than a page:
    // as text, wrapping only after a slash.
    if (typeof field === 'string' && /^https?:\/\//.test(field) && URL.canParse(field)) {
      const url = new URL(field);
      return `<span class="entry-url">${esc(url.origin)}${wrappedPath(field.slice(url.origin.length))}</span>`;
    }
    return typeof field === 'string' ? inlineMd(field)
      : `<code>${esc(Array.isArray(field) || typeof field === 'object' ? JSON.stringify(field) : String(field))}</code>`;
  };
  const table = `<table${anyOthers ? ' class="with-others"' : ''}><thead><tr><th>id</th><th>description</th>${anyOthers ? '<th>Other fields</th>' : ''}</tr></thead><tbody>${entries.map((each) => {
    const [id, entry] = each;
    const listed = others(each).map(([name, field]) => `<div class="entry-field"><code>${esc(name)}</code>: ${value(field)}</div>`).join('');
    // Its annotations under what it is.
    return `<tr id="${registryEntryAnchor(id)}"><td><code>${esc(id)}</code></td>`
      + `<td>${entry?.description ? inlineMd(entry.description) : ''}${annotationsUnder(about.annotations, 'registry', `${registry.type}.${id}`, about.show)}</td>`
      + `${anyOthers ? `<td>${listed}</td>` : ''}</tr>`;
  }).join('')}</tbody></table>`;

  // Its calls, with its domain and type filled into the path, for Try it too.
  const values = { domain: registry.domain, type: registry.type };
  const calls = registryCalls.ops.map(({ path, method, op, rawOp, entry }) => renderEndpoint(
    REGISTRY_PARAMS.reduce((filled, name) => filled.replace(`{${name}}`, values[name]), path),
    method,
    { ...op, parameters: op.parameters.map((p) => (p.in === 'path' && REGISTRY_PARAMS.includes(p.name) ? { ...p, [FIXED]: values[p.name] } : p)) },
    rawOp, registryCalls.paramNameByKey, entry.raw?.components?.schemas ?? null, entry.fileMap ?? new Map(), about, about.domain, about.prefixOf,
    entry.doc ? entry.doc.relativePath : null)).join('');
  const entry = entrySchema(registry, registryCalls);
  // One entry's name, as a resource's page names one record: problems → Problem.
  const one = singularTitle(registry.type);
  const entryFields = entry ? renderSchema(entry, null, null, null, registry.type, about) : '';

  return `<div class="resource">
    <header class="api-header">${lede ? `<p class="api-about">${lede}</p>` : ''}</header>
    ${calls ? `<h2 class="resource-h" id="calls">Calls</h2><div class="rows">${calls}</div>` : ''}
    ${entryFields ? `<h2 class="resource-h" id="fields">${esc(one)} Fields</h2><div class="resource-fields body-fields" ${nameColumn(Object.keys(entry.properties), entryFields)}>${entryFields}</div>` : ''}
    <h2 class="resource-h" id="entries">${esc(one)} Entries</h2>
    ${entries.length ? `<div class="resource-fields entries">${table}</div>` : '<p class="api-about">None yet.</p>'}
  </div>`;
}

/**
 * A registry's entry, as its page lists its fields: the entry the Registries
 * API answers with, and the fields the schema its files name adds, as the
 * record kinds' schema adds resource and domain, and the problems' a title.
 * Null when the API isn't in the set.
 */
function entrySchema(registry, registryCalls) {
  // What getting one entry answers with: the call whose path ends in another parameter.
  const get = registryCalls.ops.find((call) => call.op.operationId === REGISTRY_CALLS.get);
  const answer = get?.op.responses?.['200']?.content?.['application/json']?.schema;
  if (!answer?.properties) return null;
  // The entry its files' schema describes, and each kind of one, as the record kinds' has two.
  const url = registry.files.map((file) => file.content?.$schema).find(Boolean);
  const schema = docs.find((doc) => doc.url === url || doc.content?.$id === url)?.content;
  const own = schema?.properties?.entries?.additionalProperties ?? {};
  const kinds = [own, ...(own.oneOf ?? []), ...(own.anyOf ?? [])];
  // A field a kind forbids (`resource: false`) isn't one.
  const added = Object.fromEntries(kinds.flatMap((kind) => Object.entries(kind.properties ?? {})).filter(([, field]) => field && typeof field === 'object'));
  return {
    type: 'object',
    properties: { ...answer.properties, ...added },
    required: [...new Set([...(answer.required ?? []), ...(own.required ?? [])])],
  };
}

/**
 * The fields whose values a registry keeps (x-enum-source: { registry }),
 * each with the record it's on: a schema with a page, not one of its
 * variants, such as the fields a write takes.
 */
function registryUsers(registry) {
  const users = [];
  for (const { spec, domain } of specs.filter((each) => domainName(each.domain) === domainName(registry.domain))) {
    for (const [record, schema] of Object.entries(spec.components?.schemas ?? {})) {
      if (!recordPageOf(domain, record)) continue;
      for (const [field, prop] of Object.entries(fieldsOf(schema))) {
        if (prop?.['x-enum-source']?.registry === registry.type && !users.some((u) => u.record === record && u.field === field)) users.push({ record, field });
      }
    }
  }
  return users;
}

/**
 * The record a resource's operations serve: the schema its item's read
 * answers with, else its create's. With its name, as the schemas have it.
 *
 * @returns {{ name: string, schema: object }|null}
 */
function recordOf(ops) {
  const answer = (method, status, item) => ops.find((o) => o.method === method && o.path.endsWith('}') === item
    && localRef(o.rawOp?.responses?.[status]?.content?.['application/json']?.schema ?? o.rawOp?.responses?.[status]));
  const op = answer('get', '200', true) ?? answer('post', '201', false);
  if (!op) return null;
  const status = op.method === 'get' ? '200' : '201';
  const raw = op.rawOp.responses[status];
  const name = localRef(raw?.content?.['application/json']?.schema ?? raw);
  const schema = op.op.responses?.[status]?.content?.['application/json']?.schema;
  return name && schema ? { name, schema } : null;
}

/**
 * A list's left column, as wide as what's in it, as a table's is: its
 * longest name, or type under a name, in the monospace face, and room for
 * the mark a row that opens has.
 *
 * @param {string[]} names
 * @param {string} [html] - The list, for the types under its names
 * @returns {string} The attribute that sets it
 */
const nameColumn = (names, html = '') => {
  const longest = (list) => Math.max(0, ...list.map((text) => String(text).length));
  const types = [...html.matchAll(/class="ftype">([^<]*)</g)].map(([, type]) => type.trim());
  const rem = Math.max(longest(names) * 0.52, longest(types) * 0.45) + 1.4;
  return `style="--name-col:${Math.min(16, Math.max(5, rem)).toFixed(1)}rem"`;
};

/** A schema's own fields, through allOf. */
const fieldsOf = (schema) => ({
  ...(schema?.properties ?? {}),
  ...Object.assign({}, ...(schema?.allOf ?? []).map(fieldsOf)),
});

/**
 * The record's states, folded into one line at the top of its page: the
 * field that holds them and their names. Each state opens to the rest of its
 * description and its annotations.
 */
function statesHtml({ machine }, record, about) {
  if (!machine.states?.length) return '';
  const field = Object.entries(fieldsOf(record.schema)).find(([, prop]) => prop?.['x-enum-source']?.machine)?.[0];
  const rows = machine.states.map((state) => {
    const { first, rest } = splitFirstSentence(state.description);
    return fieldRow({
      head: `${stateBadge(state.id)}${state.id === machine.initialState ? ' <span class="first-state">first</span>' : ''}`,
      first,
      opened: `${rest ? `<div class="fdesc">${inlineMd(rest)}</div>` : ''}${annotationsUnder(about.annotations, 'state-machine', `${lowerCamel(machine.object)}.${state.id}`, about.show)}`,
    });
  }).join('');
  return `<details id="states" class="states-fold">
    <summary><span class="chevron">&#x25B6;</span> <strong>States</strong>${field ? ` of its <code>${esc(field)}</code>` : ''}: ${machine.states.map((s) => esc(s.id)).join(', ')}</summary>
    <p class="states-about">The calls marked Action move it from one to the next.</p>
    <div class="resource-fields body-fields" ${nameColumn(machine.states.map((state) => state.id))}>${rows}</div>
  </details>`;
}

/**
 * The resource's events, in one list: those its domain's AsyncAPI documents
 * name a record it serves in — its own and those under it, such as an
 * application's interviews — and those the state machines of the records it
 * serves receive, its own and any other whose page it is, such as a
 * determination's decisions. Each is a line that opens to the rest of its
 * description, who sends it and who receives it, and what the record does
 * when it receives it.
 */
function eventsHtml(domain, resource, record, found) {
  const own = [...allEvents.values()]
    .filter((event) => event.domain === domain && recordPageOf(domain, event.type.split('.').slice(-2, -1)[0] ?? '') === resource.page)
    .map((event) => event.type).sort();
  // Each event a record on this page receives, with that record's machine, for what it does.
  const view = smIndex.domains.find((each) => each.domain === domain);
  const machines = [...(found ? [found.machine] : []), ...(view?.machines ?? [])
    .filter((machine) => machine !== found?.machine && recordPageOf(domain, machine.object) === resource.page)];
  const handlerOf = new Map(machines.flatMap((machine) => (machine.on ?? [])
    .map((sub) => [sub.type, { sub, found: { machine, view: found?.view ?? view } }])).reverse());
  const handlers = new Map([...handlerOf].map(([type, { sub }]) => [type, sub]));
  const types = [...own, ...[...handlers.keys()].filter((type) => !own.includes(type)).sort()];
  if (!types.length) return { html: '', count: 0 };
  const html = types.map((type) => {
    const event = allEvents.get(type);
    const handler = handlers.get(type);
    const { first, rest } = splitFirstSentence(event?.summary || handler?.description || '');
    const receivers = (smIndex.eventIndex.subscribers[type] ?? [])
      .map((sub) => recordPageOf(sub.domain, sub.object))
      .filter((page, i, all) => page && all.indexOf(page) === i);
    const others = receivers.filter((page) => page !== resource.page)
      .map((page) => `<a href="${page}.html#${esc(eventAnchor(type))}">${esc((resourceNames.get(page) ?? page).toLowerCase())}</a>`);
    const received = handler
      ? `Received by this resource${others.length ? ` and by ${others.join(', ')}` : ''}`
      : others.length ? `Received by ${others.join(', ')}` : '';
    const sender = sentBy(type, resource, domain);
    const who = [sender && `<strong>Sent by</strong> ${sender}`, received].filter(Boolean).join(' · ');
    const does = handler
      ? `<div class="op-section does-section"><h4 class="op-h">What it does</h4>${handler.description ? `<p class="does-line">${inlineMd(handler.description)}</p>` : ''}${doesHtml(handler, handlerOf.get(type).found, domain)}</div>`
      : '';
    return operationCard({
      id: eventAnchor(type),
      // Its own record's events by their last part; any other's in full.
      lineHtml: `<code class="op-path">${esc(objectSlug(type.split('.').slice(-2, -1)[0] ?? '') === objectSlug(record.name) ? type.split('.').pop() : type).replaceAll('.', '.<wbr>')}</code>`,
      nameHtml: first ? `<span class="op-name">${inlineMd(first)}</span>` : '',
      docsHtml: `${rest ? `<div class="op-desc">${renderMarkdown(rest)}</div>` : ''}${who ? `<p class="who">${who}</p>` : ''}${does}`,
    });
  }).join('');
  return { html, count: types.length };
}

/**
 * Who sends an event, from the page of a resource: its adapter, or another
 * outside sender, by name; this resource, for an event about its own record;
 * else the action or write that does, or the timer service.
 */
function sentBy(type, resource, domain) {
  const outside = outsideSenders.get(type);
  if (outside) return outside.adapter && domainName(outside.domain) === domainName(domain) ? 'its adapter' : esc(outside.title);
  if (eventRowHref(type) === `${resource.page}.html#${eventAnchor(type)}`) return 'this resource';
  const sender = smIndex.senderOf(type);
  if (!sender) return '';
  return sender.href ? `<a href="${esc(sender.href)}">${esc(sender.label)}</a>` : esc(sender.label);
}

/** An event's row on its record's page, or its entry in the event catalog when it has no such page. */
function eventRowHref(type) {
  return eventPageOf(type) ?? eventCatalogHref(type);
}

/** An API's header on its domain's page, and its name in the page's menu. */
const API_STYLE = `
  .api-header { margin-bottom: 1.25rem; padding-bottom: 0.75rem; border-bottom: 2px solid ${COLORS.sandDark}; }
  .api-title { font-size: 1.25rem; font-weight: 800; color: ${COLORS.heading}; margin: 0 0 0.25rem; }
  .api-meta { font-size: var(--text-xs); color: ${COLORS.textLight}; margin: 0; }
  .api-meta a { color: var(--accent); text-decoration: none; }
  .api-meta code { font-size: var(--text-xs); background: ${COLORS.sandMid}; padding: 1px 5px; border-radius: 3px; }
  .api-about { font-size: var(--text-sm); color: ${COLORS.textLight}; margin: 0.35rem 0 0; }
  /* A resource's page: its states folded into a line, then its calls, fields and events. */
  .resource-h { font-size: 1rem; font-weight: 800; color: ${COLORS.heading}; margin: 2rem 0 0.75rem; display: flex; align-items: baseline; gap: 8px; }
  .states-fold { margin: 0.5rem 0 0; font-size: var(--text-sm); }
  .states-fold > summary { list-style: none; cursor: pointer; }
  .states-fold > summary::-webkit-details-marker { display: none; }
  .states-fold > summary .chevron { font-size: var(--text-xs); color: #aaa; }
  .states-about { font-size: var(--text-xs); color: ${COLORS.textLight}; margin: 0.5rem 0; }
  .first-state { font-size: var(--text-xs); color: #888; border: 1px solid #ddd; border-radius: 8px; padding: 0 6px; }
  .who, .does-line { margin: 0.4rem 0; }
  /* Calls and events: a panel of one-line rows, what it is on the left and
     what it does on the right, each opening in place. */
  .op-card { border-bottom: 1px solid var(--line); }
  .op-card:last-child { border-bottom: none; }
  .op-card > details > summary { list-style: none; }
  .op-card > details > summary::-webkit-details-marker { display: none; }
  .op-row { display: grid; grid-template-columns: minmax(0, 26rem) minmax(10rem, 1fr); gap: .2rem 1rem; align-items: baseline; padding: .5rem 0; cursor: pointer; user-select: none; }
  .op-row:hover { background: #f7f9fc; }
  /* The path beside its method, wrapping after a slash when it's long, not below it. */
  .op-row .op-line { display: flex; align-items: baseline; gap: .4rem; min-width: 0; }
  .op-row .op-line > * { flex-shrink: 0; }
  .op-row .op-line > .op-path { flex-shrink: 1; min-width: 0; }
  .op-row .chevron { font-size: var(--text-xs); color: var(--faint); width: 1rem; flex-shrink: 0; }
  .op-row .op-path { font: 400 var(--code) var(--font-mono); color: var(--ink); }
  .op-row .op-name { font-size: var(--text); color: var(--ink); }
  .op-card > details[open] > summary { border-bottom: none; }
  .op-card .op-body { background: var(--bg); border-radius: 4px; padding: .8rem 1rem; margin: .2rem 0 .6rem; }
  .op-idline { margin: 0 0 .4rem; }
  .tag { font-size: var(--text-xs); color: var(--muted); border: 1px solid var(--line); border-radius: 10px; padding: 0 .4rem; white-space: nowrap; text-decoration: none; }
  /* Fields and entries: the name and its type on the left, what it is on the right. */
  .resource-fields > .field + .field { border-top: 1px solid var(--line); }
  .resource-fields .field-summary, .resource-fields > .field:not(:has(> details)) { display: grid; grid-template-columns: minmax(0, var(--name-col, 13rem)) minmax(0, 1fr); gap: 0 1rem; align-items: baseline; padding: .5rem 0; }
  .resource-fields .field-head { display: block; padding-left: 1rem; }
  .resource-fields .field-head .chevron { display: inline-block; width: 1rem; margin-left: -1rem; }
  .resource-fields .field-head .ftype { display: block; font-size: var(--code-sm); color: var(--faint); font-family: var(--font-mono); }
  /* A resource's own description and its API, under its name, as a lede and a line. */
  .resource > .api-header { border-bottom: none; padding-bottom: 0; }
  .resource > .api-header .api-about { color: var(--muted); font-size: .95rem; max-width: 46rem; margin: 0 0 .4rem; }
  .resource > .api-header .api-about p { margin: 0; }
  .resource a { color: var(--accent); text-decoration: none; }
  /* A field's values, each with what it means: the value in its own column, as a table has it. */
  .values-table { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: .3rem .8rem; align-items: baseline; margin: .1rem 0 .3rem; }
  .value-row { display: contents; }
  .resource a:hover { text-decoration: underline; }
  .resource > .api-header .api-meta { font-size: var(--text-sm); color: var(--faint); }
  .resource-fields .field-more { background: var(--bg); border-radius: 4px; padding: .8rem 1rem; margin: 0 0 .6rem; }
  /* A registry's entries, a column for each field. */
  .resource-fields.entries { padding: 0; overflow-x: auto; }
  ${tableStyle('.entries ')}
  .entries td code { white-space: nowrap; }
  .entries .entry-field + .entry-field { margin-top: .2rem; }
  /* The id as wide as the longest; the description and the other fields sharing the rest. */
  .entries th:first-child, .entries td:first-child { width: 1%; white-space: nowrap; }
  .entries table.with-others th:not(:first-child), .entries table.with-others td:not(:first-child) { width: 50%; }
  .entries .entry-url { overflow-wrap: normal; word-break: normal; }
  /* A parameter's value, where the page fills it in. */
  .param-value { background: var(--soft); border: 1px solid var(--line); border-radius: 3px; padding: 0 .3rem; }
`;

// ── Main ──────────────────────────────────────────────────────────────────

// Each domain's APIs page, and a page for each of its resources.
const byDomainPage = new Map();
for (const entry of specs) {
  if (!byDomainPage.has(entry.domain)) byDomainPage.set(entry.domain, []);
  byDomainPage.get(entry.domain).push(entry);
}
// The Registries API's calls on one registry, which each registry's page shows
// with its domain and type filled in.
const platformOps = domainOperations([...byDomainPage].find(([domain]) => domainName(domain) === domainName(PLATFORM))?.[1] ?? []);
const registryCalls = {
  ...platformOps,
  ops: platformOps.allOps.filter((op) => Object.values(REGISTRY_CALLS).includes(op.op.operationId)),
};
for (const [domain, entries] of byDomainPage) {
  for (const { file, html } of buildDomainPages(domain, entries, registryCalls)) {
    writeFileSync(resolve(outDir, file), html, 'utf8');
    console.error(`  Written: ${file}`);
  }
}
} // end build()
