/**
 * The mock server's runtime view of an OpenAPI spec.
 *
 * What the server itself needs out of a spec — server base path, endpoint
 * list, schemas, error responses, pagination defaults. A runtime concern
 * rather than a contract one, which is why it lives with the server and not
 * in blueprint-core.
 *
 * Nothing here reads a file, deliberately. The browser entry reaches this
 * module for `apiSpecsFromDocs`, and a bundler resolves every import in a
 * graph before it tree-shakes — so a single Node import here would fail a
 * page build even though nothing in a page would call it. The functions that
 * do walk a directory are in `spec-discovery.js` (#448).
 */

import { resolverFor } from './schema-refs.js';
import { storageName, eventDomainOf } from './collection-utils.js';

/** `x-relationship.type`s resolve stamps on the operations it generates from other contracts. */
const GENERATED = new Set(['state-machine-action', 'composition', 'ruleset']);

/**
 * The name an API is known by, from the path of its OpenAPI document.
 *
 * `domains/intake/intake-openapi.yaml` is `intake`. Written out rather than
 * taken from `node:path` so this module carries no Node import, and both
 * separators are treated as separators because `doc.path` is an OS path.
 *
 * @param {string} path
 * @returns {string}
 */
export function specNameOf(path) {
  const last = String(path ?? '').split(/[/\\]/).pop() ?? '';
  return last.endsWith('-openapi.yaml') ? last.slice(0, -'-openapi.yaml'.length) : last;
}


/**
 * Extract the server's metadata from an OpenAPI document.
 *
 * Takes the document as written, `$ref`s and all. Only the top hop of each
 * schema is followed, by `resolve`: enough that a caller holding
 * `endpoint.responseSchema` has the schema object rather than a pointer to it,
 * while the nested refs inside stay refs for whatever walks in. That is the
 * difference between resolving and dereferencing — this follows one link, it
 * does not flatten a tree (#448).
 *
 * Parameters are resolved outright because they are small and every consumer
 * reads `name` and `in` off them. `components.schemas` is passed through
 * untouched: those are the definitions, not references to them.
 *
 * @param {Object} spec - An OpenAPI document, refs intact
 * @param {string} resourceName - Name of the resource (e.g., 'persons')
 * @param {{ node: Function, schema: Function }} [resolve] - Bound to this
 *   document and its set. Omitted for an already-flat document, in which case
 *   nothing needs following.
 * @param {{ adapter?: boolean, serverBasePath?: string }} [about] - What core
 *   knows of the document: whether it's an adapter's (doc.adapter), so every
 *   operation is external, and the path it's served under, its server's
 *   (doc.model.servers[0].base)
 * @returns {Object} Metadata about the API
 */
export function extractMetadata(spec, resourceName, resolve = null, { adapter = false, serverBasePath = '' } = {}) {
  // An already-flat document needs no resolution, so callers that have one —
  // the tests, and anything handed a dereferenced spec — can omit the resolver.
  const follow = resolve?.schema ?? ((schema) => schema);
  const paths = spec.paths || {};


  const metadata = {
    name: resourceName,
    title: spec.info?.title || resourceName,
    version: spec.info?.version || '1.0.0',
    serverBasePath,
    // OpenAPI writes paths relative to the server's URL, so the server's base
    // goes before every one — even a path that starts with the same word, an
    // `/orders` API's `/orders`.
    baseResource: `${serverBasePath}${Object.keys(paths).find(p => !p.includes('{')) || `/${resourceName}`}`,
    endpoints: [],
    schemas: {},
    errorResponses: {},
    pagination: {
      limitDefault: 25,
      limitMax: 100,
      offsetDefault: 0
    }
  };
  
  // Extract pagination defaults from spec
  const limitParam = follow(spec.components?.parameters?.LimitParam);
  if (limitParam?.schema) {
    metadata.pagination.limitDefault = limitParam.schema.default || 25;
    metadata.pagination.limitMax = limitParam.schema.maximum || 100;
  }
  
  const offsetParam = follow(spec.components?.parameters?.OffsetParam);
  if (offsetParam?.schema) {
    metadata.pagination.offsetDefault = offsetParam.schema.default || 0;
  }
  
  // Extract schemas
  if (spec.components?.schemas) {
    for (const [schemaName, schema] of Object.entries(spec.components.schemas)) {
      metadata.schemas[schemaName] = schema;
    }
  }

  // Extract error responses
  if (spec.components?.responses) {
    for (const [responseName, response] of Object.entries(spec.components.responses)) {
      if (responseName.includes('Error') || responseName === 'NotFound' || 
          responseName === 'BadRequest' || responseName === 'UnprocessableEntity') {
        metadata.errorResponses[responseName] = follow(response);
      }
    }
  }
  
  // Extract endpoints
  for (const [path, pathItem] of Object.entries(paths)) {
    // Get path-level parameters
    const pathParameters = (pathItem.parameters || []).map(follow);
    
    for (const [method, operation] of Object.entries(pathItem)) {
      // Skip parameters object and unsupported methods
      if (method === 'parameters' || !['get', 'post', 'patch', 'delete', 'put'].includes(method)) {
        continue;
      }

      // An operation resolve generated from another contract only documents
      // it: a state machine action, a composition or a ruleset is served from
      // that contract, so each route has one source.
      if (GENERATED.has(operation['x-relationship']?.type)) {
        continue;
      }
      
      // Merge path-level and operation-level parameters
      const operationParameters = operation.parameters || [];
      const allParameters = [...pathParameters, ...operationParameters].map(follow);
      
      const endpoint = {
        path: `${serverBasePath}${path}`,
        method: method.toUpperCase(),
        operationId: operation.operationId,
        summary: operation.summary,
        // Answered by something outside the contracts, such as a state's
        // adapter (x-relationship type external, on the operation or on an
        // adapter's whole document): the mock answers none itself.
        external: adapter || operation['x-relationship']?.type === 'external',
        parameters: allParameters,
        // Sort configuration from the operation's x-sortable extension (if
        // declared). Undefined when the operation does not opt into sorting;
        // the list handler / executeSearch reject ?sort= for such endpoints.
        sortable: operation['x-sortable'],
        requestSchema: null,
        // The ref as written, when the schema was one. `requestSchema` is the
        // object it names, for anything walking it; this is how ajv is told
        // which document to resolve the refs *inside* it against (#448).
        requestSchemaRef: null,
        responseSchema: null,
        responseSchemaRef: null,
        errorSchemas: {}
      };

      // Extract request schema
      const rawRequest = operation.requestBody?.content?.['application/json']?.schema;
      if (rawRequest) {
        endpoint.requestSchema = follow(rawRequest);
        endpoint.requestSchemaRef = typeof rawRequest.$ref === 'string' ? rawRequest.$ref : null;
      }

      // Extract response schema (200/201)
      const successStatus = method === 'post' ? '201' : '200';
      const rawResponse = operation.responses?.[successStatus]?.content?.['application/json']?.schema;
      if (rawResponse) {
        endpoint.responseSchema = follow(rawResponse);
        endpoint.responseSchemaRef = typeof rawResponse.$ref === 'string' ? rawResponse.$ref : null;
      }
      
      // Extract error schemas
      for (const [statusCode, response] of Object.entries(operation.responses || {})) {
        if (statusCode >= 400 && follow(response).content?.['application/json']?.schema) {
          endpoint.errorSchemas[statusCode] = follow(follow(response).content['application/json'].schema);
        }
      }
      
      metadata.endpoints.push(endpoint);
    }
  }
  
  return metadata;
}




/**
 * The server's view of every OpenAPI document in a set.
 *
 * Takes `docs` rather than a directory, which is what lets the same call serve
 * both boot paths: Node walks a tree, a page reads an artifact, and from there
 * the question is identical (#448).
 *
 * No dereferencing. The refs in these documents all name other documents in
 * the same set, so nothing is missing — and inlining them would multiply every
 * shared schema by the number of places referencing it. Each API carries a
 * `resolve` bound to its own document instead, so a caller walking a schema
 * follows a ref where it meets one.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs
 * @returns {object[]} One metadata object per OpenAPI document
 */
/**
 * Say what each endpoint's path is — a resource's collection, one of its
 * items, a singleton, or the caller's own record at `/me` — give each the
 * resource it acts on and where that resource's records are kept, and say
 * which POSTs are calls rather than creates. All of it read from core's model
 * of the document, never worked out from how a path is spelled.
 *
 * A create acts on a resource's collection, an update or a delete on its item.
 * A POST to a path that is no resource's collection — an adapter's evaluate
 * endpoint, with no list and no item — is a call: the mock keeps nothing for it
 * and emits no event. An operation on one key of a metadata map has no
 * resource either, and emits none. A path the model has no resource for keeps
 * its records under its own path.
 *
 * @param {object} metadata - From extractMetadata
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {string} domain - The API's (eventDomainOf)
 */
function markResources(metadata, doc, domain) {
  const resources = doc.model?.resources ?? [];
  const singletons = resources.flatMap((r) => r.singletons);
  const base = metadata.serverBasePath ?? '';
  for (const endpoint of metadata.endpoints) {
    const path = endpoint.path.slice(base.length);
    const singleton = singletons.find((r) => r.paths.collection === path);
    const collection = resources.find((r) => r.paths.collection === path);
    const item = resources.find((r) => r.paths.item === path);
    const me = path.endsWith('/me') ? resources.find((r) => r.paths.collection === path.slice(0, -'/me'.length)) : null;
    // One object the API has, with no parent: `/environment`.
    const topLevel = (doc.model?.singletons ?? []).some((s) => s.path === path);
    const [kind, resource] = singleton ? ['singleton', singleton]
      : collection ? ['collection', collection]
      : item ? ['item', item]
      : me ? ['me', me]
      : topLevel ? ['top-level-singleton', null]
      : [null, null];
    endpoint.kind = kind;
    endpoint.modelResource = resource;
    endpoint.collectionName = storageName(domain, resource ? resource.paths.collection : path);
    if (endpoint.method === 'POST' && kind !== 'collection') { endpoint.isCall = true; continue; }
    if (kind !== 'me' && resource?.name) endpoint.resource = { name: resource.name, eventName: resource.eventName };
  }
}

export function apiSpecsFromDocs(docs) {
  const loaded = [];

  for (const doc of docs.filter((d) => d.type === 'openapi')) {
    const name = specNameOf(doc.path);
    try {
      const resolve = resolverFor(doc, docs);
      // The domain is the contract's directory, which is what a person names
      // it by; the spec's own name comes from its file and can differ.
      // `doc` is the document itself, so core's answer to what something
      // attaches to (`extract`'s `api`) finds the API loaded from it.
      const metadata = extractMetadata(doc.content, name, resolve, { adapter: doc.adapter, serverBasePath: doc.model.servers[0]?.base ?? '' });
      const domain = doc.domain ?? null;
      markResources(metadata, doc, eventDomainOf({ ...metadata, domain }));
      loaded.push({ ...metadata, resolve, relativePath: doc.relativePath, domain, doc });
    } catch (error) {
      console.warn(`Warning: Could not read spec ${name}:`, error.message);
    }
  }

  return loaded;
}

/**
 * Where each resource's records are kept, so a related record is found by its
 * domain and resource name without guessing at its collection — and where it
 * is read, so a link to one points at its own route, in its own API. Read from
 * core's model of the API documents, so a TranscriptionProfile served at
 * /profiles is found in `transcription/profiles`. A resource name is unique
 * only within a domain, so both are by domain, then name. Each mock keeps its
 * own (instance.js).
 *
 * `aliases` are the other names a step may give a collection, each to the one
 * it's kept under: the domain written as the API's server base, where the two
 * differ, and the shorthand core's validator accepts for a nested collection —
 * its parent's segment made singular, then its own: `intake/application-members`
 * for `intake/applications/members` (core's buildCollectionIndex, indexes.js).
 * The shorthand is core's naming, matched here so a contract it accepts runs;
 * nothing is classified by it.
 *
 * @param {object[]} apiSpecs - From apiSpecsFromDocs
 * @returns {{ collections: Map<string, Map<string, string>>, itemPaths: Map<string, Map<string, { path: string, parameter: string }>>, aliases: Map<string, string> }}
 */
export function resourceIndex(apiSpecs) {
  const collections = new Map();
  const itemPaths = new Map();
  const aliases = new Map();
  for (const api of apiSpecs) {
    const domain = eventDomainOf(api);
    const base = (api.serverBasePath ?? '').replace(/^\//, '');
    if (!collections.has(domain)) collections.set(domain, new Map());
    if (!itemPaths.has(domain)) itemPaths.set(domain, new Map());
    for (const top of api.doc?.model?.resources ?? []) {
      for (const resource of [top, ...top.singletons]) {
        const path = resource.paths.collection;
        const collection = storageName(domain, path);
        const segments = path.split('/').filter((s) => s && !s.startsWith('{'));
        const shorthand = segments.length >= 2
          ? [...segments.slice(0, -2), `${segments.at(-2).replace(/s$/, '')}-${segments.at(-1)}`].join('/')
          : null;
        for (const prefix of new Set([domain, base].filter(Boolean))) {
          for (const name of [segments.join('/'), shorthand].filter(Boolean)) {
            const alias = `${prefix}/${name}`;
            if (alias !== collection && !aliases.has(alias)) aliases.set(alias, collection);
          }
        }
        if (resource.name && !collections.get(domain).has(resource.name)) {
          collections.get(domain).set(resource.name, collection);
          const item = resource.paths.item;
          if (item) itemPaths.get(domain).set(resource.name, { path: `${api.serverBasePath ?? ''}${item}`, parameter: resource.item.parameter });
        }
      }
    }
  }
  return { collections, itemPaths, aliases };
}

/**
 * Which record each resource's records sit under, by the name its events carry
 * (`intake.application_income`) — an income's events find the application
 * above it — so an event is keyed by the record that owns it (emit-event.js).
 *
 * @param {object[]} apiSpecs - From apiSpecsFromDocs
 * @returns {Map<string, { collection: string, parent: string|null, parentField: string|null }>}
 */
export function eventOwnersOf(apiSpecs) {
  const owners = new Map();
  for (const api of apiSpecs) {
    const domain = eventDomainOf(api);
    const resources = api.doc?.model?.resources ?? [];
    const byCollection = new Map(resources.map((r) => [r.paths.collection, r]));
    for (const resource of resources) {
      const collection = resource.paths.collection;
      if (!resource.eventName || !collection) continue;
      const parent = resource.parent ? byCollection.get(resource.parent) : null;
      owners.set(`${domain}.${resource.eventName}`, {
        collection: storageName(domain, collection),
        parent: parent?.eventName ? `${domain}.${parent.eventName}` : null,
        parentField: parent?.item?.parameter ?? null,
      });
    }
  }
  return owners;
}
