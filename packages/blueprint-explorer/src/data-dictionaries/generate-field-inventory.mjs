#!/usr/bin/env node
/**
 * generate-field-inventory.mjs
 *
 * Generates a domain field inventory YAML in dot-notation from an OpenAPI spec.
 * Walks schemas reachable from the spec, emitting one line per leaf field.
 *
 * Usage:
 *   node generate-field-inventory.mjs --domain=intake
 *   node generate-field-inventory.mjs --spec=path/to/spec.yaml [--overlay=path/to/overlay.yaml] [--out=output.yaml]
 *   node generate-field-inventory.mjs --spec=path/to/specs/ [--overlay=path/to/overlays/] [--out=path/to/output/]
 *   node generate-field-inventory.mjs --domain=intake --spec=path/to/specs/ [--overlay=...] [--out=...]
 *
 * Flags:
 *   --domain    Domain name filter. Without --spec, looks for {domain}-openapi.yaml in CONTRACTS_DIR.
 *               With --spec=<folder>, filters specs in that folder whose filename includes the domain.
 *   --spec      Path to an OpenAPI file or a folder of OpenAPI files.
 *               Defaults to CONTRACTS_DIR when --domain is given without --spec.
 *   --overlay   Path to an overlay file or folder of overlay files to apply before generating.
 *   --out       Output file path (single spec) or directory. Defaults to output/{stem}-field-inventory.yaml.
 */

import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join, resolve, relative, basename } from 'path';
import yaml from 'js-yaml';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import { contractFileMap } from '../contract-files.js';
import { dereferenceDoc } from '../lib/dereference.js';
import { scriptFlags } from '../lib/flags.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const PROJECT_ROOT = resolve(__dirname, '../../..');
const BUILD_SCRIPT = resolve(__dirname, '../../../blueprint-cli/scripts/build.js');

// ─── Schema helpers ───────────────────────────────────────────────────────────

// ─── Schema helpers ───────────────────────────────────────────────────────────

/**
 * Collect all properties from a schema and its allOf parts (merged, last wins).
 * Works on fully-dereferenced schemas — no $ref resolution needed here.
 */
function collectProps(schema) {
  if (!schema || typeof schema !== 'object') return {};
  const result = {};
  for (const part of schema.allOf || []) Object.assign(result, collectProps(part));
  if (schema.properties) Object.assign(result, schema.properties);
  return result;
}

/** True if a schema resolves to an object with sub-properties. */
function hasProps(schema) {
  return Object.keys(collectProps(schema)).length > 0;
}

/** Build a leaf entry for a scalar field. */
export function buildLeaf(schema, descriptionOverride) {
  if (!schema || typeof schema !== 'object') return { type: 'string' };
  const entry = {};

  if (schema.enum) {
    entry.type = 'enum';
    entry.values = schema.enum;
  } else if (schema.format === 'uuid') {
    entry.type = 'uuid';
  } else if (schema.format === 'date-time') {
    entry.type = 'datetime';
  } else if (schema.format === 'date') {
    entry.type = 'date';
  } else if (schema.format === 'email') {
    entry.type = 'email';
  } else {
    // A field with one fixed value, such as `const: true`, has that value's type.
    const fixed = schema.const === undefined || schema.const === null ? null : typeof schema.const;
    entry.type = schema.type || (fixed === 'boolean' || fixed === 'number' || fixed === 'string' ? fixed : null) || 'string';
  }

  const rel = schema['x-relationship'];
  if (rel?.resource) entry.relationship = rel.resource;

  const desc = descriptionOverride ?? schema.description;
  if (desc) entry.description = desc;
  return entry;
}

/** True when schema uses oneOf + discriminator (a typed variant union). */
function isDiscriminatedOneOf(schema) {
  return schema && typeof schema === 'object'
    && Array.isArray(schema.oneOf)
    && typeof schema.discriminator?.propertyName === 'string';
}

/**
 * Walk a discriminated oneOf schema, emitting the fields every variant has
 * plain, and the rest annotated with appliesWhen: the discriminator's values
 * of the variants that have them. A variant's value is its discriminator
 * property's enum, or else its key in the discriminator's mapping, which
 * follows the oneOf's order. A variant may be made of any number of allOf
 * parts, such as a shared base, its own fields and the server's.
 */
function walkDiscriminatedOneOf(schema, prefix, entries, visited) {
  const discriminatorProp = schema.discriminator.propertyName;
  const mapped = Object.keys(schema.discriminator.mapping ?? {});
  const variants = schema.oneOf.map((variant, i) => {
    const props = collectProps(variant);
    return { props, values: props[discriminatorProp]?.enum ?? (mapped[i] ? [mapped[i]] : []) };
  });
  const names = [...new Set(variants.flatMap(({ props }) => Object.keys(props)))];

  for (const name of names) {
    if (isInfraField(name)) continue;
    const having = variants.filter(({ props }) => name in props);
    if (name === discriminatorProp) {
      // The discriminator itself, with every variant's value.
      const values = [...new Set(variants.flatMap((variant) => variant.values))];
      emitField(values.length ? { ...having[0].props[name], enum: values } : having[0].props[name], `${prefix}.${name}`, entries, visited);
      continue;
    }
    if (having.length === variants.length) {
      emitField(having[0].props[name], `${prefix}.${name}`, entries, visited);
      continue;
    }
    const values = [...new Set(having.flatMap((variant) => variant.values))];
    if (!values.length) continue; // only in a catch-all variant
    const appliesWhen = values.length === 1
      ? `${discriminatorProp} = ${values[0]}`
      : `${discriminatorProp} in [${values.join(', ')}]`;
    const variantEntries = new Map();
    emitField(having[0].props[name], `${prefix}.${name}`, variantEntries, new WeakSet());
    for (const [path, entry] of variantEntries) entries.set(path, { ...entry, appliesWhen });
  }
}

/**
 * Returns true for fields that are API infrastructure rather than domain data:
 *   - Standard audit timestamps (createdAt, updatedAt) — universal REST convention
 */
function isInfraField(name) {
  return name === 'createdAt' || name === 'updatedAt' || name === '_links';
}

function walkSchema(schema, prefix, entries, visited) {
  if (!schema || typeof schema !== 'object') return;
  if (visited.has(schema)) return;
  visited.add(schema);

  // A record that is one of several kinds, such as a suggestion.
  if (isDiscriminatedOneOf(schema)) {
    walkDiscriminatedOneOf(schema, prefix, entries, visited);
    return;
  }

  // Check allOf parts for any discriminated oneOf sub-schemas
  for (const part of schema.allOf || []) {
    if (isDiscriminatedOneOf(part)) {
      walkDiscriminatedOneOf(part, prefix, entries, visited);
    }
  }

  for (const [name, propSchema] of Object.entries(collectProps(schema))) {
    if (isInfraField(name)) continue;
    emitField(propSchema, `${prefix}.${name}`, entries, visited);
  }
}

/**
 * Emit one field, recursing into objects and arrays of objects.
 */
function emitField(schema, path, entries, visited) {
  if (!schema || typeof schema !== 'object') return;

  if (schema.type === 'array') {
    const items = schema.items;
    if (!items || typeof items !== 'object') return;

    if (items.enum) {
      // e.g. programsAppliedFor[], roles[]
      const entry = { type: 'enum', values: items.enum };
      if (schema.description) entry.description = schema.description;
      entries.set(`${path}[]`, entry);
    } else if (hasProps(items)) {
      // Array of objects — recurse with [] suffix; always emit header
      const listTypeName = items.title ?? items['x-schema-name'];
      entries.set(`${path}[]`, { type: listTypeName ? `list(${listTypeName})` : 'list', ...(schema.description ? { description: schema.description } : {}) });
      if (!visited.has(items)) walkSchema(items, `${path}[]`, entries, visited);
    } else {
      // Array of scalars
      entries.set(`${path}[]`, buildLeaf(items, schema.description));
    }
    return;
  }

  if (isDiscriminatedOneOf(schema)) {
    if (!visited.has(schema)) walkDiscriminatedOneOf(schema, path, entries, visited);
    return;
  }

  // x-relationship fields are FK references. Treat as leaf regardless of whether
  // the built spec has inlined the related object (e.g. via style: expand).
  // The field inventory describes schema structure, not resolution artifacts.
  if (schema['x-relationship']?.resource) {
    entries.set(path, buildLeaf(schema));
    return;
  }

  if (hasProps(schema)) {
    // Nested object — always emit type header, then recurse
    const typeName = schema['x-schema-name'] ?? schema.title;
    entries.set(path, { type: typeName ?? 'object', ...(schema.description ? { description: schema.description } : {}) });
    if (!visited.has(schema)) walkSchema(schema, path, entries, visited);
    return;
  }

  entries.set(path, buildLeaf(schema));
}

// ─── Output helpers ───────────────────────────────────────────────────────────

/** Reorder entries so uuid fields come first within each parent namespace.
 *  Builds a tree, sorts each node's direct children (uuids before others),
 *  then flattens depth-first so parent entries always precede their children. */
function hoistIds(entries) {
  const keySet = new Set(entries.keys());

  // Build child lists: parent is the nearest ancestor key that exists in entries,
  // or null for true roots (no ancestor in the map).
  const children = new Map(); // parentKey|null → [key, ...]
  const roots = [];
  for (const key of entries.keys()) {
    const lastDot = key.lastIndexOf('.');
    const parentPath = lastDot === -1 ? null : key.slice(0, lastDot);
    const parent = parentPath !== null && keySet.has(parentPath) ? parentPath : null;
    if (parent === null) {
      roots.push(key);
    } else {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(key);
    }
  }

  // Sort each group: uuids first, then others (stable within each group)
  function sortGroup(keys) {
    keys.sort((a, b) => {
      const aUuid = entries.get(a)?.type === 'uuid' ? 0 : 1;
      const bUuid = entries.get(b)?.type === 'uuid' ? 0 : 1;
      return aUuid - bUuid;
    });
  }
  sortGroup(roots);
  for (const kids of children.values()) sortGroup(kids);

  // DFS: emit parent, then recurse into children
  const out = new Map();
  function emit(key) {
    out.set(key, entries.get(key));
    for (const child of children.get(key) ?? []) emit(child);
  }
  for (const key of roots) emit(key);
  return out;
}

/** An entry as the inventory writes it: its description on one line. */
const oneLine = (entry) => (entry.description ? { ...entry, description: String(entry.description).replace(/\s+/g, ' ').trim() } : entry);

/** Serialize an entry to compact inline YAML matching the hand-written format: { key: value } */
function serializeEntry(entry) {
  const inner = yaml.dump(entry, { flowLevel: 0, lineWidth: -1, quotingType: "'", forceQuotes: false }).trimEnd();
  // Add spaces inside braces and ensure appliesWhen values are always single-quoted
  return inner
    .replace(/^\{/, '{ ')
    .replace(/\}$/, ' }')
    .replace(/\bappliesWhen: (?!')([^}]+?) \}/, (_, val) => `appliesWhen: '${val.trim()}' }`);
}

/** Section header comment. */
function section(title) {
  return `# ── ${title} ${'─'.repeat(Math.max(0, 76 - title.length))}`;
}

// ─── Raw spec helpers (for schema-name extraction before dereferencing) ───────

/** Extract schema name from a raw "#/components/schemas/Foo" $ref string. */
function refToSchemaName(ref) {
  return typeof ref === 'string'
    ? (ref.match(/^#\/components\/schemas\/(.+)$/)?.[1] ?? null)
    : null;
}

/**
 * Extract the schema name referenced by the 200/201 response of a raw operation.
 * Works on the un-dereferenced spec where $refs are still strings.
 */
function responseSchemaName(rawOp) {
  if (!rawOp) return null;
  const content = (rawOp.responses?.['200'] || rawOp.responses?.['201'])
    ?.content?.['application/json'];
  return refToSchemaName(content?.schema?.$ref);
}

/**
 * Extract the schema name from a raw PATCH/POST request body.
 * Works on the un-dereferenced spec where $refs are still strings.
 */
function requestBodySchemaName(rawOp) {
  if (!rawOp) return null;
  const content = rawOp.requestBody?.content?.['application/json'];
  return refToSchemaName(content?.schema?.$ref);
}

/** Whether a schema is a page of records — an `items` array — rather than one. */
function isListEnvelope(schema) {
  if (!schema || typeof schema !== 'object') return false;
  if (schema.properties?.items?.type === 'array') return true;
  return (schema.allOf ?? []).some(isListEnvelope);
}

// ─── Per-spec processing ──────────────────────────────────────────────────────

async function processSpec(specPath, outputPath, ctx = {}) {
  const {
    specDirIsPreResolved: _specDirIsPreResolved,
    searchDir: _searchDir,
    searchDirStat: _searchDirStat,
    loaded = null,
  } = ctx;

  const specFilename = basename(specPath);
  const absoluteSpecPath = resolve(specPath);

  let rawPaths = loaded?.rawPaths ?? {};
  let spec = loaded?.spec ?? null;
  let baseUrl;
  let specContent;
  let tempDir = null;

  if (loaded) {
    // A document of the set, already dereferenced (generateFromDocs).
  } else if (_specDirIsPreResolved) {
    // Specs are already resolved — use them directly. $RefParser resolves all
    // $refs (including cross-package refs like ../../../blueprint-core/...) from
    // the real filesystem via the original spec path as base URL.
    baseUrl = absoluteSpecPath;
    specContent = readFileSync(absoluteSpecPath, 'utf8');
  } else {
    // No pre-built spec dir — run the build pipeline on CONTRACTS_DIR first.
    // specDir is the full root so shared components/ and schemas/ are available.
    const specDir = _searchDirStat?.isFile() ? dirname(_searchDir) : _searchDir;
    tempDir = mkdtempSync(join(tmpdir(), 'field-inventory-'));
    const builtSpecDir = join(tempDir, 'build');
    const result = spawnSync(process.execPath, [BUILD_SCRIPT, `--spec=${specDir}`, `--out=${builtSpecDir}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const relSpecPath = relative(specDir, absoluteSpecPath);
    const builtSpecFile = join(builtSpecDir, relSpecPath);
    // The build writes its output even when validation finds errors in the
    // set, and exits non-zero; the inventory needs only the built spec, so it
    // fails only when there's none to read.
    if (result.status !== 0 && !existsSync(builtSpecFile)) {
      throw new Error(`The build failed:\n${result.stderr || result.stdout}`);
    }
    baseUrl = existsSync(builtSpecFile) ? builtSpecFile : absoluteSpecPath;
    specContent = existsSync(builtSpecFile)
      ? readFileSync(builtSpecFile, 'utf8')
      : readFileSync(absoluteSpecPath, 'utf8');
  }

  if (!loaded) {
    try {
      // Parse twice: rawPaths needs $ref strings intact for root-resource detection,
      // but $RefParser.dereference mutates the object it receives in-place.
      rawPaths = (yaml.load(specContent, { schema: yaml.CORE_SCHEMA })).paths ?? {};

      console.error(`Loading ${specFilename}…`);
      spec = await $RefParser.dereference(
        baseUrl,
        yaml.load(specContent, { schema: yaml.CORE_SCHEMA }),
        { dereference: { circular: 'ignore' } }
      );
    } finally {
      if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    }
  }

  // Annotate components.schemas with x-schema-name so emitField can emit type
  // headers for named objects. Done post-dereference since $RefParser has fully
  // resolved all external $refs into spec.components.schemas by this point.
  for (const [name, schema] of Object.entries(spec?.components?.schemas ?? {})) {
    if (schema && typeof schema === 'object' && !schema['x-schema-name']) {
      schema['x-schema-name'] = name;
    }
  }

  const schemas = spec.components?.schemas ?? {};

  // sections: [{ title, entries: Map<path, entryObject> }]
  const sections = [];

  // ── Detect all root resources ─────────────────────────────────────────────
  //
  // A root is any /{collection}/{id} path that returns a record or accepts one.
  // A read-only resource is still data — this used to require a PATCH, which
  // left every domain without updates (case management, documents) undocumented.
  // The dot-notation prefix is derived from the ID parameter name (e.g. applicationId → application).
  // Domains with multiple top-level resources (e.g. workflow: queues + tasks) produce
  // one section per root plus their respective sub-resources.

  const roots = [];
  for (const [rawPath, methods] of Object.entries(rawPaths)) {
    const match = rawPath.match(/^\/([^/]+)\/\{([^}]+)\}$/);
    if (!match) continue;
    const writableSchemaName = requestBodySchemaName(methods.patch);
    // A GET that answers with a page of records (the registry's /registry/{type})
    // is a list, not a record.
    const readName = responseSchemaName(methods.get);
    const readableSchemaName = isListEnvelope(schemas[readName]) ? null : readName;
    if (!writableSchemaName && !readableSchemaName) continue;
    roots.push({
      collection: match[1],
      prefix: match[2].replace(/Id$/, ''), // e.g. 'applicationId' → 'application'
      writableSchemaName,
      readableSchemaName,
    });
  }

  if (roots.length === 0) {
    console.warn(`  ${specFilename}: no root resource found (need /{collection}/{id} returning or accepting a record) — skipping`);
    return;
  }

  for (const { collection: rootCollection, prefix: rootPrefix, writableSchemaName: rootWritableSchemaName, readableSchemaName: rootReadableSchemaName } of roots) {
    console.error(`  Root resource: ${rootCollection} (prefix: ${rootPrefix}, schema: ${rootReadableSchemaName ?? rootWritableSchemaName})`);

    // ── Scan sub-resource paths in spec order ───────────────────────────────
    //
    // Two-pass: item paths (/{root}/{rootId}/{resource}/{resourceId}) mark a resource
    // as a collection. Remaining /{root}/{rootId}/{resource} paths are singletons.
    // Scoped to this root so paths from other roots are ignored.

    const resourceOrder = []; // resource names in first-seen order
    const resourceMap = new Map(); // resource → { isCollection, schemaName }

    const itemRe = new RegExp(`^\\/${rootCollection}\\/\\{[^}]+\\}\\/([^/{}]+)\\/\\{[^}]+\\}$`);
    const subRe  = new RegExp(`^\\/${rootCollection}\\/\\{[^}]+\\}\\/([^/{}]+)$`);

    for (const [rawPath, methods] of Object.entries(rawPaths)) {
      const itemMatch = rawPath.match(itemRe);
      if (itemMatch) {
        const resource = itemMatch[1];
        const schemaName = responseSchemaName(methods.get);
        if (!resourceMap.has(resource)) resourceOrder.push(resource);
        // Item path always wins (gives the single-item schema, not the List wrapper)
        if (schemaName) resourceMap.set(resource, { isCollection: true, schemaName });
        continue;
      }

      const subMatch = rawPath.match(subRe);
      if (!subMatch) continue;
      const resource = subMatch[1];
      if (resourceMap.has(resource)) continue; // item path already set it — don't downgrade

      const op = methods.get || methods.put || methods.patch;
      const schemaName = responseSchemaName(op);
      if (!schemaName) continue;
      resourceOrder.push(resource);
      resourceMap.set(resource, { isCollection: false, schemaName });
    }

    // ── Root resource fields ──────────────────────────────────────────────
    // Prefer the GET response schema (superset: includes read-only fields like id,
    // status, timestamps) over the writable schema (PATCH body only).
    const rootSchema = schemas[rootReadableSchemaName] ?? schemas[rootWritableSchemaName];
    if (rootSchema) {
      const rawEntries = new Map();
      walkSchema(rootSchema, rootPrefix, rawEntries, new WeakSet());

      // Remove sub-resource fields — those are emitted as their own sections.
      const subPrefixes = resourceOrder.map(r => {
        const camel = r.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        return `${rootPrefix}.${camel}[]`;
      });
      for (const key of rawEntries.keys()) {
        if (subPrefixes.some(p => key === p || key.startsWith(`${p}.`))) rawEntries.delete(key);
      }

      const entries = hoistIds(rawEntries);
      const rootTitle = rootReadableSchemaName ?? (rootPrefix.charAt(0).toUpperCase() + rootPrefix.slice(1));
      if (entries.size > 0) sections.push({ title: rootTitle, entries });
    }

    // ── Sub-resources (collections and singletons) ────────────────────────
    for (const resource of resourceOrder) {
      const info = resourceMap.get(resource);
      if (!info?.schemaName || !schemas[info.schemaName]) continue;

      const camel = resource.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const prefix = info.isCollection ? `${rootPrefix}.${camel}[]` : `${rootPrefix}.${camel}`;

      const rawEntries = new Map();
      walkSchema(schemas[info.schemaName], prefix, rawEntries, new WeakSet());
      const hoisted = hoistIds(rawEntries);
      const entries = new Map();
      if (info.isCollection) {
        const about = schemas[info.schemaName].description;
        entries.set(prefix, { type: `list(${info.schemaName})`, ...(about ? { description: about } : {}) });
      }
      for (const [k, v] of hoisted) entries.set(k, v);
      if (entries.size > 0) sections.push({ title: info.schemaName, entries });
    }
  }

  const xDomain = spec.info?.['x-domain'] ?? basename(specPath).replace(/-openapi\.ya?ml$/, '');

  // ── Merge with existing field inventory if present ────────────────────────
  // Parse existing sections by title so specs sharing a domain can append.
  const existingSections = new Map(); // title → lines[]
  if (existsSync(outputPath)) {
    const existing = readFileSync(outputPath, 'utf8').split('\n');
    let currentTitle = null;
    let currentLines = [];
    for (const line of existing) {
      const headerMatch = line.match(/^# ── (.+?) ─+$/);
      if (headerMatch) {
        if (currentTitle !== null) existingSections.set(currentTitle, currentLines);
        currentTitle = headerMatch[1].trim();
        currentLines = [line];
      } else if (currentTitle !== null) {
        currentLines.push(line);
      }
    }
    if (currentTitle !== null) existingSections.set(currentTitle, currentLines);
  }

  // ── Write field inventory ─────────────────────────────────────────────────
  const header = existingSections.size === 0 ? [
    `# ${xDomain} field inventory`,
    `# Do not edit — regenerate with: node generate-field-inventory.mjs --domain=${xDomain}`,
    '',
  ] : [];

  const newSectionLines = [];
  for (const { title, entries } of sections) {
    if (existingSections.has(title)) continue; // already present — skip
    newSectionLines.push(section(title));
    newSectionLines.push('');
    for (const [path, entry] of entries) {
      newSectionLines.push(`${path}: ${serializeEntry(oneLine(entry))}`);
    }
    newSectionLines.push('');
  }

  const existingLines = [...existingSections.values()].flat();
  const lines = [...header, ...existingLines, ...newSectionLines];

  const outDir = dirname(outputPath);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  writeFileSync(outputPath, lines.join('\n'), 'utf8');
  console.error(`  Generated ${outputPath}`);
}

// ─── Exported API ─────────────────────────────────────────────────────────────

export async function generate({ specDir, outDir, domain: domainFilter = null }) {
  const sDir = resolve(specDir);
  const sDirStat = statSync(sDir, { throwIfNoEntry: false });
  const sPreResolved = sDirStat?.isDirectory() &&
    readdirSync(sDir, { recursive: true }).some(f => typeof f === 'string' && f.endsWith('-openapi.yaml'));
  const ctx = { specDirIsPreResolved: sPreResolved, searchDir: sDir, searchDirStat: sDirStat };

  if (!sDirStat) throw new Error(`Spec path not found: ${sDir}`);

  let specEntries;
  if (sDirStat.isFile()) {
    const fileMap = contractFileMap(dirname(sDir));
    const entry = fileMap.get(sDir);
    specEntries = [[sDir, entry?.domain ?? null]];
  } else {
    const fileMap = contractFileMap(sDir);
    let entries = [...fileMap.entries()]
      .filter(([absPath, e]) => e.type === 'openapi' && !absPath.endsWith('-openapi-examples.yaml'));
    if (domainFilter) entries = entries.filter(([, e]) => e.domain === domainFilter);
    if (entries.length === 0) throw new Error(`No openapi files found in ${sDir}`);
    specEntries = entries.map(([absPath, e]) => [absPath, e.domain]);
  }

  for (const [specPath, fileDomain] of specEntries) {
    const outPath = resolve(outDir);
    const outputPath = outPath.endsWith('.yaml') || outPath.endsWith('.yml')
      ? outPath
      : join(outPath, `${fileDomain ?? basename(specPath).replace(/-openapi\.ya?ml$/, '')}-field-inventory.yaml`);
    await processSpec(specPath, outputPath, ctx);
  }
}

/**
 * The field inventory of each OpenAPI document of a contract set, from its
 * documents: each one's $refs followed to the set's other documents, by URL
 * or by path, rather than to files.
 *
 * @param {{ docs: import('@codeforamerica/blueprint-core').Doc[], outDir: string }} options
 */
export async function generateFromDocs({ docs, outDir }) {
  const apis = docs.filter((doc) => doc.type === 'openapi' && !doc.relativePath.endsWith('-openapi-examples.yaml'));
  for (const doc of apis) {
    const outputPath = join(resolve(outDir), `${doc.domain ?? basename(doc.relativePath).replace(/-openapi\.ya?ml$/, '')}-field-inventory.yaml`);
    console.error(`Loading ${basename(doc.relativePath)}…`);
    const spec = await dereferenceDoc(doc, docs);
    await processSpec(doc.relativePath, outputPath, { loaded: { rawPaths: doc.content?.paths ?? {}, spec } });
  }
}

// ─── CLI entry point ──────────────────────────────────────────────────────────

if (process.argv[1] === __filename) {
  const flags = scriptFlags('Usage: node generate-field-inventory.mjs --spec=<file-or-folder> --out=<file-or-folder> [--domain=<domain>]', {
    options: { out: { type: 'string' }, domain: { type: 'string' } },
    required: ['spec', 'out'],
  });
  generate({ specDir: flags.spec, outDir: flags.out, domain: flags.domain })
    .catch(err => { console.error(err.message); process.exit(1); });
}
