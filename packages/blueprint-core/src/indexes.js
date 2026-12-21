/**
 * Cross-document indexes.
 *
 * Every index is built once over the whole document set and passed to the
 * passes that need it. All three take docs — nothing here reads from disk,
 * because the caller has already loaded what it wants examined.
 *
 * These were previously three functions under two names: two different
 * `buildSchemaIndex` implementations (one returning where a schema lives, one
 * returning the resolved schema) and two unrelated `buildEndpointIndex`
 * implementations that happened to share a name. The schema pair is merged
 * here; the endpoint pair is separated into the two distinct things it always
 * was — `buildRelationshipIndex` for artifact-to-endpoint links and
 * `buildCollectionIndex` for collection lookups.
 */

import { resolveSchemaRefs, collectTopLevelProperties } from './json-schema/index.js';
import { indexByRelativePath } from './ref-lookup.js';
import { extractDomain } from './contract-types.js';

const ENDPOINT_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** @param {import('../types.js').Doc[]} docs */
const openapiDocs = (docs) => docs.filter((d) => d.type === 'openapi');

/**
 * Schemas by context and name. One name can mean different things in two
 * contexts — two packages may both have a `Note` — so a schema is found by the
 * context asking for it, never by its name alone. Within a context the first
 * declaration of a name wins; two resources of one name there are an error
 * of their own (duplicate-resource).
 *
 * @typedef {{ spec: object, specFile?: string, schema: object, properties: object }} SchemaEntry
 * @typedef {{
 *   get: (context: string|null, name: string) => SchemaEntry|undefined,
 *   has: (context: string|null, name: string) => boolean,
 *   names: (context: string|null) => string[],
 * }} SchemaIndex
 *
 * @param {Iterable<[string|null, string, SchemaEntry]>} entries - Context, name and schema
 * @returns {SchemaIndex}
 */
export function schemaIndexOf(entries) {
  const byContext = new Map();
  for (const [context, name, entry] of entries) {
    if (!byContext.has(context)) byContext.set(context, new Map());
    const byName = byContext.get(context);
    if (!byName.has(name)) byName.set(name, entry);
  }
  return {
    get: (context, name) => byContext.get(context)?.get(name),
    has: (context, name) => Boolean(byContext.get(context)?.has(name)),
    names: (context) => [...(byContext.get(context)?.keys() ?? [])],
  };
}

/**
 * Every schema the OpenAPI documents of the set declare, by context and name
 * (schemaIndexOf): `spec`/`specFile` say where it's declared, and
 * `schema`/`properties` its resolved form.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {SchemaIndex}
 */
export function buildSchemaIndex(docs) {
  const byRelativePath = indexByRelativePath(docs);
  const entries = [];

  for (const doc of openapiDocs(docs)) {
    const schemas = doc.content?.components?.schemas;
    if (!schemas) continue;
    const context = doc.domain ?? extractDomain(doc.content);

    for (const [name, rawSchema] of Object.entries(schemas)) {
      const schema = resolveSchemaRefs(rawSchema, {
        spec: doc.content, byRelativePath, fromPath: doc.relativePath,
      });
      entries.push([context, name, {
        spec: doc.content,
        specFile: doc.path,
        schema,
        properties: collectTopLevelProperties(doc.content, schema),
      }]);
    }
  }

  return schemaIndexOf(entries);
}

/**
 * Index endpoints by the contract artifact they were generated from.
 *
 * Keyed `{type}:{domain}:{id}` from each operation's `x-relationship`, and
 * `{type}:{domain}:{resource}:{id}` where it names a resource, as a state
 * machine action's does: two machines in a domain can each have a `close`.
 * So the explorer can link an artifact back to the endpoint it produced, and
 * to the document that endpoint is in. Plain `fk` relationships are
 * field-level, not endpoint-level, and are skipped.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, { path: string, method: string, file: string|null, api: string|null }>}
 */
export function buildRelationshipIndex(docs) {
  const index = new Map();

  for (const doc of openapiDocs(docs)) {
    for (const [path, pathItem] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of ENDPOINT_METHODS) {
        const rel = pathItem?.[method]?.['x-relationship'];
        if (!rel?.type || rel.type === 'fk') continue;
        if (!rel.domain || !rel.id) continue;

        const key = [rel.type, rel.domain, rel.resource, rel.id].filter(Boolean).join(':');
        if (!index.has(key)) index.set(key, { path, method, file: doc.relativePath ?? null, domain: doc.domain ?? null });
      }
    }
  }

  return index;
}

/**
 * Index collection paths to the schema their GET returns.
 *
 * Keyed `domain/collection` — the non-parameter path segments joined and
 * prefixed by `x-domain` — so a state machine's `call:` target can be checked
 * against a real endpoint. Nested item endpoints also register the shorthand
 * the state machine convention uses: `intake/application-members` for
 * `/applications/{id}/members/{id}`.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, string|null>} Collection key → response schema name
 */
export function buildCollectionIndex(docs) {
  const index = new Map();

  for (const doc of openapiDocs(docs)) {
    const domain = doc.content?.info?.['x-domain'];
    if (!domain || !doc.content.paths) continue;

    for (const [path, pathItem] of Object.entries(doc.content.paths)) {
      const nonParamSegs = path.split('/').filter(Boolean).filter((s) => !s.startsWith('{'));
      if (nonParamSegs.length === 0) continue;

      const endsWithParam = path.endsWith('}');
      const schemaName = responseSchemaName(pathItem.get);

      // The item endpoint (/things/{id}) and the collection endpoint (/things)
      // share a key. The item wins, because it returns the resource schema
      // itself rather than a list wrapper, and that is what field references
      // like $thing.id resolve against.
      const key = `${domain}/${nonParamSegs.join('/')}`;
      if (!endsWithParam && index.has(key)) continue;
      index.set(key, schemaName);

      if (endsWithParam && nonParamSegs.length >= 2) {
        const parent = nonParamSegs.at(-2);
        const child = nonParamSegs.at(-1);
        const parentSingular = parent.endsWith('s') ? parent.slice(0, -1) : parent;
        const shorthand = `${domain}/${parentSingular}-${child}`;
        if (!index.has(shorthand)) index.set(shorthand, schemaName);
      }
    }
  }

  return index;
}

/**
 * Property names available on each collection's resource, keyed `domain/collection`.
 *
 * Composed from the two indexes that already exist rather than walking the
 * specs again: the collection index says which schema a collection returns,
 * the schema index says what that schema's properties are.
 *
 * The key keeps its domain. Collection names are not unique across domains —
 * `platform/events` is an OpenAPI resource while a workflow metric's
 * `collection: events` is the runtime event stream — and matching on the bare
 * name silently checks fields against an unrelated schema.
 *
 * @param {Map<string, string|null>} collectionIndex - From buildCollectionIndex, keyed `{context}/{path}`
 * @param {import('./indexes.js').SchemaIndex} schemaIndex - From buildSchemaIndex
 * @returns {Map<string, Set<string>>}
 */
export function buildCollectionPropertyIndex(collectionIndex, schemaIndex) {
  const index = new Map();

  for (const [key, schemaName] of collectionIndex) {
    if (!schemaName) continue;

    const properties = schemaIndex.get(key.split('/')[0], schemaName)?.properties;
    if (!properties) continue;

    index.set(key, new Set(properties.keys?.() ?? Object.keys(properties)));
  }

  return index;
}

/**
 * Each domain's OpenAPI documents, with the path needed to resolve their refs.
 * An annotation names a resource, not a file, so every one of the domain's
 * documents is searched for the schema it names.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, Array<{ spec: object, filePath: string, relativePath: string|null }>>}
 */
export function buildSpecsByDomain(docs) {
  const index = new Map();

  for (const doc of openapiDocs(docs)) {
    const domain = doc.content?.info?.['x-domain'];
    if (!domain) continue;
    // Every API of the domain: a domain can have several, such as
    // transcription's transcripts and sessions.
    // relativePath, not a set root: refs now resolve by naming a document in
    // the set rather than by being inside a bounding directory.
    if (!index.has(domain)) index.set(domain, []);
    index.get(domain).push({ spec: doc.content, filePath: doc.path, relativePath: doc.relativePath });
  }

  return index;
}

/**
 * Action keys state machines define, as `{object}.{actionId}`.
 *
 * This is the vocabulary an annotation's `operations:` section may name.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Set<string>}
 */
export function buildActionIndex(docs) {
  return machineKeys(docs, 'actions');
}

/**
 * State keys state machines define, as `{object}.{stateId}`.
 *
 * This is the vocabulary an annotation's `state-machine:` section may name.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Set<string>}
 */
export function buildStateIndex(docs) {
  return machineKeys(docs, 'states');
}

/**
 * `{object}.{id}` for each item of a list every state machine has.
 *
 * @param {import('../types.js').Doc[]} docs
 * @param {'actions'|'states'} list
 * @returns {Set<string>}
 */
function machineKeys(docs, list) {
  const index = new Set();

  for (const doc of docs) {
    if (doc.type !== 'state-machine') continue;

    for (const machine of doc.model?.machines ?? []) {
      if (!machine.object) continue;
      for (const item of Array.isArray(machine[list]) ? machine[list] : []) {
        if (item?.id) index.add(`${machine.object.toLowerCase()}.${item.id}`);
      }
    }
  }

  return index;
}

/**
 * Facts each ruleset declares, by the domain that owns it and its name
 * (`intake/interviewFlags`): a ruleset's name is a name in its domain, so two
 * domains can each have one of a name.
 *
 * Read from the rules documents, which declare the facts, and from compiled
 * graphs for a set that has only those. It used to read graphs alone, and
 * resolve validates before compiling any, so an annotation naming no fact
 * passed resolve and failed later, in a separate validate run.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, { domain: string, ruleset: string, facts: Set<string> }>}
 */
export function buildGraphIndex(docs) {
  const index = new Map();

  for (const doc of docs) {
    if (doc.type === 'rules') {
      for (const [ruleset, { facts = [] } = {}] of Object.entries(doc.content?.rulesets ?? {})) {
        index.set(`${doc.content.domain}/${ruleset}`, {
          domain: doc.content.domain,
          ruleset,
          facts: new Set(facts.map((fact) => fact?.path).filter(Boolean)),
        });
      }
    }
  }
  for (const doc of docs) {
    const { domain, ruleset } = doc.content ?? {};
    if (doc.type === 'graph' && ruleset && !index.has(`${domain}/${ruleset}`)) {
      index.set(`${domain}/${ruleset}`, { domain, ruleset, facts: new Set(Object.keys(doc.content.facts ?? {})) });
    }
  }

  return index;
}

/**
 * The domains that have a ruleset of a name, for saying where one is when
 * it was looked for in the wrong domain.
 *
 * @param {Map<string, { domain: string, ruleset: string }>} graphs - From buildGraphIndex
 * @param {string} ruleset
 * @returns {string[]}
 */
export function domainsWithRuleset(graphs, ruleset) {
  return [...graphs.values()].filter((entry) => entry.ruleset === ruleset).map((entry) => entry.domain);
}

/**
 * Entry IDs of each registry, by domain and type (`platform/policies`): a
 * registry is a domain's list, and an annotation cites its entries using the
 * registry type as the field name.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Map<string, Set<string>>}
 */
export function buildRegistryEntryIndex(docs) {
  const index = new Map();

  for (const doc of docs) {
    if (doc.type !== 'registry' || typeof doc.content?.type !== 'string') continue;
    const domain = doc.domain ?? extractDomain(doc.content);
    const key = `${domain}/${doc.content.type}`;
    const ids = index.get(key) ?? new Set();
    for (const id of Object.keys(doc.content.entries ?? {})) ids.add(id);
    index.set(key, ids);
  }

  return index;
}

/**
 * Index the event channels each AsyncAPI document declares.
 *
 * `bySpec` is keyed by filename; `all` is every channel in the set, for
 * checking that an event a machine names is documented somewhere.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ bySpec: Map<string, Set<string>>, all: Set<string> }}
 */
export function buildChannelIndex(docs) {
  const bySpec = new Map();
  const all = new Set();

  for (const doc of docs) {
    if (doc.type !== 'asyncapi') continue;

    const channels = new Set(Object.keys(doc.content?.channels ?? {}));
    bySpec.set((doc.relativePath ?? doc.path).split('/').pop(), channels);
    for (const channel of channels) all.add(channel);
  }

  return { bySpec, all };
}

/**
 * Name of the schema a GET returns, whether returned directly or as list items.
 *
 * @param {object} getOp - The `get` operation of a path item
 * @returns {string|null}
 */
function responseSchemaName(getOp) {
  const schema = getOp?.responses?.['200']?.content?.['application/json']?.schema;
  return schemaNameFromRef(schema?.$ref) ?? schemaNameFromRef(schema?.properties?.items?.$ref);
}

/**
 * @param {string|undefined} ref
 * @returns {string|null}
 */
function schemaNameFromRef(ref) {
  const match = typeof ref === 'string' ? ref.match(/^#\/components\/schemas\/(.+)$/) : null;
  return match ? match[1] : null;
}
