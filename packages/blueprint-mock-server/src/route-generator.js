/**
 * Dynamic route generator
 * Creates Express routes from OpenAPI specifications
 */

import { createListHandler } from './handlers/list-handler.js';
import { extractExpandFields, applyExpand, getItemSchema } from './handlers/expand-utils.js';
import { createGetHandler } from './handlers/get-handler.js';
import { jsonBody, readJsonBody, queryOf } from './http/request.js';
import { addRoute, routesFrom, tagRoutesAddedBy, routeKey, templateOf } from './http/route-table.js';
import { registerReadRoute, heldHere, referencesByTarget } from './references.js';
import { createCurrentUserHandler } from './handlers/current-user-handler.js';
import { createCreateHandler } from './handlers/create-handler.js';
import { createUpdateHandler, buildChanges } from './handlers/update-handler.js';
import { createDeleteHandler } from './handlers/delete-handler.js';
import { createTransitionHandler } from './handlers/transition-handler.js';
import { createSearchHandler } from './handlers/search-handler.js';
import { createDocumentUploadHandler, createDocumentVersionUploadHandler } from './handlers/document-upload-handler.js';
import { createDocumentContentHandler } from './handlers/document-content-handler.js';
import { evaluate } from '@codeforamerica/blueprint-rules-engine';
import { assembleSectionIndex, assembleSectionPanel, assemblePlainComposition, deriveStateResource, findStateRecord, listStateRecords, upsertStateRecord, toExpressPath, registerParentLink } from './composition-assembler.js';
import { emitEvent } from './emit-event.js';
import { governorsByRoute, checkGoverned } from './governed-resources.js';
import { createErrorResponse } from './validator.js';

/**
 * A check of a request body against an operation's schema, for a governed
 * create or update to run between its role check and its conditions.
 */
function bodyCheckFor(endpoint, apiMetadata, key, schemas) {
  return (body) => () => {
    if (!endpoint.requestSchema) return null;
    const { valid, errors } = schemas.validate(body, endpoint.requestSchema, key,
      { relativePath: apiMetadata.relativePath, ref: endpoint.requestSchemaRef });
    if (valid) return null;
    const { message, details } = createErrorResponse(errors, 422);
    return { status: 422, error: message, details };
  };
}
import { idempotencyOf, withIdempotency } from './idempotency.js';
import { operationsOf } from './operation-calls.js';
import { storageName, eventDomainOf, extractPrimaryParam } from './collection-utils.js';
import { editableResources, assembleEditable, createEditablePatchHandler, registerEditableOperation } from './editable-composition.js';
import { PAGINATION_DEFAULTS, STATE_RECORDS_LIMIT_MAX, sortItems, filterItems } from './search-engine.js';
import { extractCallerRoles, callerHeader, traceparentOf, callerOf } from './auth-context.js';
import { slaTypesOfDomain } from './sla-engine.js';

/** A 400 for a sort= that can't be applied, as every list endpoint returns it. */
function sortErrorResponse(error) {
  const details = error.field !== undefined ? [{ field: error.field, message: error.message }] : [];
  return Response.json({ code: error.code, message: error.message, details }, { status: 400 });
}

function internalError(res, error) {
  res.status(500).json({ code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', details: [{ message: error.message }] });
}

/**
 * A 404 when the parent a nested path names isn't there, else null. Only the
 * immediate parent is looked up, as a nested list always has.
 *
 * @param {object} store
 * @param {object} instance
 * @param {{ collection: string, name: string|null }|null} parent - Where the parent's records are kept, and its resource's name
 * @param {string} parentId
 * @returns {Response|null}
 */
function parentNotFound(store, instance, parent, parentId) {
  // A parent forwarded to a real service has its records there, not here.
  if (!parent || !heldHere(instance, parent.collection)) return null;
  const { items } = store.findAll(parent.collection, { id: parentId }, { limit: 1 });
  if (items.length > 0) return null;
  return Response.json({ code: 'NOT_FOUND', message: `${parent.name ?? 'Parent'} not found` }, { status: 404 });
}

/**
 * Create a GET handler for a singleton sub-resource.
 * Looks up the resource by parent field value (e.g., applicationId) rather than by its own id.
 */
function createSingletonGetHandler(endpoint, parentParam, parentField, deps = {}) {
  const { store } = deps;
  return (request, { params }) => {
    const parentId = params[parentParam];
    const { items } = store.findAll(endpoint.collectionName, { [parentField]: parentId }, { limit: 1 });
    if (items.length === 0) {
      // Singleton sub-resources always exist conceptually — initialize an empty one on first access.
      const newRecord = { id: crypto.randomUUID(), [parentField]: parentId };
      store.insertResource(endpoint.collectionName, newRecord);
      return Response.json(newRecord);
    }
    return Response.json(items[0]);
  };
}

/**
 * Create a PATCH handler for a singleton sub-resource.
 * Upsert semantics: creates the record if it doesn't exist, updates it if it does.
 * Singleton sub-resources have no POST endpoint, so PATCH must serve as the creation
 * path for resources not auto-created by the rules engine (e.g., household-info).
 */
function createSingletonUpdateHandler(apiMetadata, endpoint, parentParam, parentField, deps = {}) {
  const { store, instance } = deps;
  return async (request, { params }) => {
    const parentId = params[parentParam];
    const requestBody = (await readJsonBody(request)).value;

    if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
      return Response.json({ code: 'BAD_REQUEST', message: 'Request body must be a JSON object', details: [{ field: 'body', message: 'must be object' }] }, { status: 400 });
    }
    if (Object.keys(requestBody).length === 0) {
      return Response.json({ code: 'BAD_REQUEST', message: 'Request body must contain at least one field to update', details: [{ field: 'body', message: 'minProperties: 1' }] }, { status: 400 });
    }

    const { items } = store.findAll(endpoint.collectionName, { [parentField]: parentId }, { limit: 1 });
    let result;
    let action;
    let eventData;

    if (items.length === 0) {
      // No record yet — create one (upsert)
      const newRecord = { id: crypto.randomUUID(), [parentField]: parentId, ...requestBody };
      store.insertResource(endpoint.collectionName, newRecord);
      result = store.findAll(endpoint.collectionName, { id: newRecord.id }, { limit: 1 }).items[0];
      action = 'created';
      eventData = { ...result };
    } else {
      const before = { ...items[0] };
      result = store.update(endpoint.collectionName, items[0].id, requestBody);
      action = 'updated';
      eventData = { changes: buildChanges(before, result) };
    }

    // Named for the resource the API's model says this is, as every event
    // is; a singleton the document gives no schema sends none.
    if (endpoint.resource) try {
      emitEvent({
        instance,
        domain: eventDomainOf(apiMetadata),
        object: endpoint.resource.eventName,
        action,
        resourceId: result.id,
        source: apiMetadata.serverBasePath,
        data: eventData,
        callerId: callerHeader(request, 'x-caller-id'),
        callerRoles: extractCallerRoles(request),
        traceparent: traceparentOf(request),
        now: result.updatedAt,
      });
    } catch (e) { /* non-fatal */ }

    return Response.json(result);
  };
}

/**
 * The state machine governing a resource: the one core attached to it, in the
 * same API document. Matched on the resource itself, so a `Delivery` served at
 * `/deliveries` finds its machine however its collection is spelled.
 *
 * @param {Array} stateMachines - Loaded state machine entries, each with the `resource` core found for it and its API document's `path` as `apiPath`
 * @param {object|null} resource - From core's model of the API document (spec-loader.js markResources)
 * @param {object|null} [api] - The API document the resource is in
 * @returns {{ stateMachine, machine, object } | undefined}
 */
function machineFor(stateMachines, resource, api = null) {
  if (!resource) return undefined;
  return (Array.isArray(stateMachines) ? stateMachines : []).find((s) =>
    s.resource?.paths.collection === resource.paths.collection && (!api || !s.apiPath || s.apiPath === api.path));
}

/**
 * Convert OpenAPI path format to Express path format
 * Example: /persons/{personId} => /persons/:personId
 */
function convertPathFormat(path) {
  return path.replace(/\{([^}]+)\}/g, ':$1');
}


/**
 * Merge URL path params into a request body for sub-resource POST handlers.
 *
 * Sub-sub-resource routes like POST /applications/{applicationId}/members/{memberId}/incomes
 * have multiple {paramName} path segments. The persisted record needs every
 * parent FK denormalized onto it (per the schema's required[] list); the
 * URL is the authoritative source for those identities.
 *
 * Spreading every param into the body is safe because request schemas in
 * the contracts use additionalProperties: true. Path params win on key
 * collision: a client cannot override the URL-supplied parent FK by also
 * passing it in the body.
 */
export function mergePathParamsIntoBody(body, params) {
  return { ...(body || {}), ...(params || {}) };
}

/**
 * Extract default values for required fields in a JSON Schema (handles allOf).
 *
 * The engine guarantees the response schema's `required` contract for every
 * persisted resource. Two cases produce a default:
 *   - required + type: 'array'            -> []
 *   - required + type: ['X', 'null']      -> null  (any nullable type wins)
 *
 * Non-required fields and required non-nullable scalars get no default — the
 * caller (request body or state-machine procedure) must supply them or fail
 * loudly via schema validation. This prevents masking real validation gaps.
 *
 * Returns a defaults map like { evidence: [], description: null }.
 *
 * `follow` resolves a `$ref` to the schema it names. Needed because the specs
 * are no longer dereferenced before the server reads them (#448): a composed
 * schema's `allOf` members are usually refs, and without following them this
 * sees no properties at all and produces no defaults. That failed quietly —
 * a Verification's required `documentRequests` came back undefined instead of
 * `[]`, which no unit test caught because the fixtures are already flat.
 *
 * @param {object} responseSchema
 * @param {(schema: *) => *} [follow] - From `api.resolve.schema`. Identity
 *   when omitted, which is right for a schema that carries no refs.
 */
export function extractRequiredDefaults(responseSchema, follow = (x) => x) {
  if (!responseSchema) return {};
  const defaults = {};
  const root = follow(responseSchema);
  const schemas = (root.allOf || [root]).map(follow);
  // Collect all property definitions across all allOf members so that
  // required fields declared in one schema can reference types defined in another.
  const allProps = Object.assign({}, ...schemas.map(s => s.properties || {}));
  for (const s of schemas) {
    for (const field of (s.required || [])) {
      const prop = follow(allProps[field]);
      if (!prop) continue;
      // Nullable wins over array: a type union that includes 'null' means
      // the schema explicitly allows null content, even for arrays.
      if (Array.isArray(prop.type) && prop.type.includes('null')) {
        defaults[field] = null;
      } else if (prop.type === 'array') {
        defaults[field] = [];
      }
    }
  }
  return defaults;
}

/**
 * Register routes for an API specification
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Object} apiMetadata - API metadata from OpenAPI spec
 * @param {string} baseUrl - Base URL for Location headers
 * @param {Array} stateMachines - State machine entries for this API's domain (from discoverStateMachines)
 * @param {Array} [slaTypes] - SLA types, by domain
 * @param {Object} [deps] - Shared dependencies ({ store, instance }): the mock serving them (instance.js)
 * @returns {Array} Array of registered endpoint info
 */
export function registerRoutes(routes, apiMetadata, baseUrl, stateMachines, slaTypes = [], deps = {}) {
  const { store, instance } = deps;
  const registeredEndpoints = [];
  const governors = governorsByRoute(stateMachines, deps.apiSpecs ?? []);

  console.log(`  Registering routes for ${apiMetadata.title}...`);

  // Sort endpoints so literal path segments are registered before parameterized ones.
  // Express uses first-match-wins, so /users/me must be registered before /users/:userId
  // regardless of the order they appear in the OpenAPI spec.
  const sortedEndpoints = [...apiMetadata.endpoints].sort((a, b) => {
    const aHasParam = a.path.includes('{');
    const bHasParam = b.path.includes('{');
    if (aHasParam !== bHasParam) return aHasParam ? 1 : -1;
    return 0;
  });

  for (const endpoint of sortedEndpoints) {
    const expressPath = convertPathFormat(endpoint.path);
    const method = endpoint.method.toLowerCase();
    const relativePath = endpoint.path.slice(apiMetadata.serverBasePath?.length ?? 0);
    // A method this has no handler for, unless something registered before
    // already serves the route, as a composition's routes serve a state
    // record's PUT; addRoute keeps the first.
    const unsupported = (on) => {
      if (routes.has(routeKey(method, templateOf(expressPath)))) return;
      console.warn(`    Warning: Unsupported method ${method.toUpperCase()} on ${on}${endpoint.path}`);
    };
    // What the path is and the resource it serves, from core's model of the
    // document (spec-loader.js markResources). A path the model has no
    // resource for — and metadata built without a document — is served by its
    // shape alone: a path ending in a parameter is an item, any other a
    // collection.
    const kind = endpoint.kind ?? null;
    const resource = endpoint.modelResource ?? null;
    const parentResource = resource?.parent
      ? (apiMetadata.doc?.model?.resources ?? []).find((r) => r.paths.collection === resource.parent)
      : null;
    const parent = parentResource
      ? { collection: storageName(eventDomainOf(apiMetadata), parentResource.paths.collection), name: parentResource.name }
      : null;
    const collectionName = endpoint.collectionName ?? storageName(eventDomainOf(apiMetadata), relativePath);
    const endpointWithCollection = { ...endpoint, collectionName };
    const isCollection = kind === 'collection' || (!kind && !endpoint.path.endsWith('}'));
    const isItem = kind === 'item' || (!kind && endpoint.path.endsWith('}'));

    let handler = null;
    let description = '';

    if (endpoint.operationId === 'uploadDocument') {
      addRoute(routes, 'POST', expressPath, createDocumentUploadHandler(baseUrl, deps),
        { operationId: endpoint.operationId, description: 'Upload document (multipart)' });
      registeredEndpoints.push({ method: 'POST', path: expressPath, description: 'Upload document (multipart)' });
      console.log(`    POST   ${expressPath} - Upload document (multipart)`);
      continue;
    } else if (endpoint.operationId === 'uploadDocumentVersion') {
      addRoute(routes, 'POST', expressPath, createDocumentVersionUploadHandler(baseUrl, deps),
        { operationId: endpoint.operationId, description: 'Upload document version (multipart)' });
      registeredEndpoints.push({ method: 'POST', path: expressPath, description: 'Upload document version (multipart)' });
      console.log(`    POST   ${expressPath} - Upload document version (multipart)`);
      continue;
    } else if (endpoint.operationId === 'getDocumentVersionContent') {
      addRoute(routes, 'GET', expressPath, createDocumentContentHandler(deps),
        { operationId: endpoint.operationId, description: 'Get document version file content' });
      registeredEndpoints.push({ method: 'GET', path: expressPath, description: 'Get document version file content' });
      console.log(`    GET    ${expressPath} - Get document version file content`);
      continue;
    } else if (endpoint.operationId === 'search') {
      // Cross-resource search endpoint — custom handler
      handler = createSearchHandler(apiMetadata, deps);
      description = 'Cross-resource search';
    } else if (kind === 'me') {
      // GET /resource/me — the caller's own record, in the resource's collection
      if (method !== 'get') {
        unsupported('');
        continue;
      }
      handler = createCurrentUserHandler(apiMetadata, endpointWithCollection, deps);
      description = 'Get authenticated user';
    } else if (kind === 'singleton') {
      // Singleton: at most one per parent (e.g., /applications/{applicationId}/interview)
      const parentParam = extractPrimaryParam(endpoint.path);
      const parentField = parentParam; // URL param name == field name on the sub-resource
      if (method === 'get') {
        handler = createSingletonGetHandler(endpointWithCollection, parentParam, parentField, deps);
        description = 'Get singleton sub-resource';
      } else if (method === 'patch') {
        handler = createSingletonUpdateHandler(apiMetadata, endpointWithCollection, parentParam, parentField, deps);
        description = 'Update singleton sub-resource';
      } else {
        unsupported('singleton ');
        continue;
      }
    } else if (!kind && method === 'post' && /\}\/[^/{}]+$/.test(endpoint.path) && !endpoint.external) {
      // A transition is served from its state machine, which is what
      // produced it (registerStateMachineRoutes), and the operation resolve
      // generated for it is skipped when the document is loaded. One
      // written by hand has no behavior of its own to serve; if a state
      // machine action produces the same route, that serves it, and resolve
      // refuses the pair. An operation something outside the contracts
      // answers, such as an adapter's POST /streams/{id}/stop, isn't a
      // transition: it's served below, by a stub or a routing handler.
      console.warn(`    Warning: POST ${endpoint.path} is written by hand, not generated from a state machine, so it is not served as written`);
      continue;
    } else if (isCollection && !parent) {
      if (method === 'get') {
        // GET /resources - List/search
        handler = createListHandler(apiMetadata, endpointWithCollection, deps);
        description = 'List/search resources';
      } else if (method === 'post') {
        // POST /resources - Create, with the state machine governing the
        // resource, when one does.
        const smEntry = machineFor(stateMachines, resource, apiMetadata.doc);
        const smForEndpoint = smEntry?.stateMachine || null;
        const machineForEndpoint = smEntry?.machine || null;
        const domainSlaTypes = smForEndpoint ? slaTypesOfDomain(slaTypes, smForEndpoint.domain) : [];
        const requiredDefaults = extractRequiredDefaults(endpoint.responseSchema, apiMetadata.resolve?.schema);
        if (machineForEndpoint?.initialState) requiredDefaults.status = machineForEndpoint.initialState;
        if (Object.keys(requiredDefaults).length > 0) store.registerCollectionDefaults(collectionName, requiredDefaults);
        const baseCreateHandler = createCreateHandler(apiMetadata, endpointWithCollection, baseUrl, smForEndpoint, domainSlaTypes, machineForEndpoint, deps, { defaults: requiredDefaults });
        // A machine may guard the creation of its own object. There is no record
        // yet, so its guards see only the body and the caller.
        const createGovernors = governors.get(`create ${apiMetadata.domain} ${relativePath}`) ?? [];
        const checkCreateBody = bodyCheckFor(endpoint, apiMetadata, `${collectionName}-create`, instance.schemas);
        handler = createGovernors.length === 0 ? baseCreateHandler : async (request, ctx) => {
          const sent = await jsonBody(request.clone());
          const refused = checkGoverned({
            governors: createGovernors,
            verb: 'create',
            params: ctx.params,
            body: sent,
            caller: callerOf(request),
            store,
            instance,
            checkBody: checkCreateBody(sent),
          });
          if (refused) return Response.json({ code: refused.code, message: refused.message, details: refused.details }, { status: refused.status });
          return baseCreateHandler(request, ctx);
        };
        description = 'Create resource';
      } else {
        unsupported('collection ');
        continue;
      }
    } else if (isCollection) {
      // Nested collection: /resources/{parentId}/subResources
      const parentParam = extractPrimaryParam(endpoint.path);
      const parentField = parentParam; // URL param name == field name on the sub-resource
      if (method === 'get') {
        const pagination = apiMetadata.pagination || {};
        handler = (request, { params }) => {
          const parentId = params[parentParam];
          const noParent = parentNotFound(store, instance, parent, parentId);
          if (noParent) return noParent;
          // List sub-resources filtered by parent ID plus any extra query field filters,
          // calling findAll directly rather than routing through createListHandler.
          const query = queryOf(request);
          const limitDefault = pagination.limitDefault ?? PAGINATION_DEFAULTS.limitDefault;
          const limitMax = pagination.limitMax ?? PAGINATION_DEFAULTS.limitMax;
          const limit = Math.min(parseInt(query.limit) || limitDefault, limitMax);
          const offset = parseInt(query.offset) || 0;
          const reservedParams = new Set(['limit', 'offset', 'q', 'sort']);
          const extraFilters = Object.fromEntries(
            Object.entries(query).filter(([k]) => !reservedParams.has(k))
          );
          const filters = { [parentField]: parentId, ...extraFilters };
          let items;
          let total;
          if (endpoint.sortable || query.sort || query.q) {
            // Searched and ordered the same as a top-level list: every record
            // under the parent, matched against `q`, sorted as the operation's
            // x-sortable says, then paged.
            let all = store.findAll(endpointWithCollection.collectionName, filters, { limit: null }).items;
            if (query.q) all = filterItems(all, { q: query.q });
            if (endpoint.sortable || query.sort) {
              const sorted = sortItems(all, query, endpoint.sortable);
              if (sorted.error) return sortErrorResponse(sorted.error);
              all = sorted.items;
            }
            total = all.length;
            items = all.slice(offset, offset + limit);
          } else {
            ({ items, total } = store.findAll(endpointWithCollection.collectionName, filters, { limit, offset }));
          }
          const itemSchema = getItemSchema(endpoint.responseSchema, apiMetadata.schemas, apiMetadata.resolve?.schema);
          const expandFields = extractExpandFields(itemSchema, apiMetadata.resolve?.schema, instance.resources, eventDomainOf(apiMetadata));
          const expandedItems = expandFields.length > 0
            ? items.map(item => applyExpand(item, expandFields, (c, id) => store.findById(c, id)))
            : items;
          return Response.json({ items: expandedItems, total, limit, offset, hasNext: offset + items.length < total });
        };
        description = 'List sub-resources';
      } else if (method === 'post') {
        const subSmEntry = machineFor(stateMachines, resource, apiMetadata.doc);
        const subSmForEndpoint = subSmEntry?.stateMachine || null;
        const subMachineForEndpoint = subSmEntry?.machine || null;
        const subDomainSlaTypes = subSmForEndpoint ? slaTypesOfDomain(slaTypes, subSmForEndpoint.domain) : [];
        const subRequiredDefaults = extractRequiredDefaults(endpoint.responseSchema, apiMetadata.resolve?.schema);
        if (subMachineForEndpoint?.initialState) subRequiredDefaults.status = subMachineForEndpoint.initialState;
        if (Object.keys(subRequiredDefaults).length > 0) store.registerCollectionDefaults(collectionName, subRequiredDefaults);
        const baseCreateHandler = createCreateHandler(apiMetadata, endpointWithCollection, baseUrl, subSmForEndpoint, subDomainSlaTypes, subMachineForEndpoint, deps, { defaults: subRequiredDefaults });
        // The machines guarding this create, matched on the path as the API
        // document writes it, without the server's base.
        const createGovernors = governors.get(`create ${apiMetadata.domain} ${relativePath}`) ?? [];
        const checkCreateBody = bodyCheckFor(endpoint, apiMetadata, `${collectionName}-create`, instance.schemas);
        handler = async (request, ctx) => {
          // Nothing is created under a parent that isn't there, as nothing is listed under one.
          const noParent = parentNotFound(store, instance, parent, ctx.params[parentParam]);
          if (noParent) return noParent;
          // Spread ALL path params, not just the last one — sub-sub-resource
          // routes (e.g. /applications/{applicationId}/members/{memberId}/incomes)
          // need every parent FK on the persisted record. See mergePathParamsIntoBody.
          // Passed through ctx because a Request body cannot be reassigned.
          const sent = await jsonBody(request);
          const body = mergePathParamsIntoBody(sent, ctx.params);
          const refused = checkGoverned({
            governors: createGovernors,
            verb: 'create',
            params: ctx.params,
            body,
            caller: callerOf(request),
            store,
            instance,
            checkBody: checkCreateBody(sent),
          });
          if (refused) return Response.json({ code: refused.code, message: refused.message, details: refused.details }, { status: refused.status });
          // The body is validated as the client sent it, and the parent ids
          // from the path merged in after — so a create schema that allows no
          // extra fields still accepts a nested create, and the path's ids
          // still win over anything the body says.
          return baseCreateHandler(request, { ...ctx, body: sent, enrichmentData: { ...ctx.params } });
        };
        description = 'Create sub-resource';
      } else {
        unsupported('sub-collection ');
        continue;
      }
    } else if (isItem) {
      // An item, top-level or nested: /resources/{id}, /resources/{parentId}/sub/{subId}
      const label = parent ? 'sub-resource' : 'resource';
      if (method === 'get') {
        handler = createGetHandler(apiMetadata, endpointWithCollection, deps);
        description = `Get ${label} by ID`;
      } else if (method === 'patch') {
        const smEntry = machineFor(stateMachines, resource, apiMetadata.doc);
        const baseUpdateHandler = createUpdateHandler(apiMetadata, endpointWithCollection, smEntry?.stateMachine || null, [], smEntry?.machine || null, deps);
        const updateGovernors = governors.get(`update ${apiMetadata.domain} ${relativePath}`) ?? [];
        const checkUpdateBody = bodyCheckFor(endpoint, apiMetadata, `${collectionName}-update`, instance.schemas);
        handler = updateGovernors.length === 0 ? baseUpdateHandler : async (request, ctx) => {
          const change = await jsonBody(request.clone());
          const refused = checkGoverned({
            governors: updateGovernors,
            verb: 'update',
            params: ctx.params,
            body: change,
            caller: callerOf(request),
            store,
            instance,
            checkBody: checkUpdateBody(change),
          });
          if (refused) return Response.json({ code: refused.code, message: refused.message, details: refused.details }, { status: refused.status });
          return baseUpdateHandler(request, ctx);
        };
        description = `Update ${label}`;
      } else if (method === 'delete') {
        handler = createDeleteHandler(apiMetadata, endpointWithCollection, deps);
        description = `Delete ${label}`;
      } else {
        unsupported('item ');
        continue;
      }
    } else {
      console.warn(`    Warning: Unsupported endpoint ${method.toUpperCase()} ${endpoint.path}`);
      continue;
    }

    // An operation something outside the contracts answers (x-relationship
    // type external), such as a state's adapter's: the mock doesn't answer it
    // itself. A stub stands in, or routing sends the call to the real one.
    if (endpoint.external) {
      handler = (request) => {
        const { pathname } = new URL(request.url);
        const httpStub = instance.stubs.matchAndPopHttp(request.method, pathname);
        if (httpStub) return Response.json(httpStub.response?.body ?? {}, { status: httpStub.response?.status ?? 200 });
        return Response.json({
          code: 'NOT_IMPLEMENTED',
          message: `${request.method} ${pathname} is answered outside the contracts (x-relationship type external), so the mock cannot answer it itself. Register an HTTP stub for it: POST /mock/stubs/http with match { method: "${request.method}", url: "${pathname}" }, or route the API to the real service.`,
        }, { status: 501 });
      };
    }

    // An operation that declares the Idempotency-Key header honors it. Outermost,
    // so a repeat is answered from what was stored without running anything.
    const idempotency = idempotencyOf(endpoint);
    if (idempotency.declared) handler = withIdempotency(handler, idempotency, deps);

    // Add to the route table. Express mounting happens once, afterwards, in
    // mountExpress — this function no longer knows about Express.
    addRoute(routes, method, expressPath, handler, {
      operationId: endpoint.operationId,
      description,
    });

    // Where this collection's records are read, so an id pointing into it can
    // be checked here unless the route is later forwarded to a real service.
    if (method === 'get' && isItem) {
      registerReadRoute(instance, collectionName, routes, routeKey('GET', templateOf(expressPath)));
    }

    registeredEndpoints.push({
      method: method.toUpperCase(),
      path: endpoint.path,
      expressPath,
      description,
      operationId: endpoint.operationId
    });

    console.log(`    ${method.toUpperCase().padEnd(6)} ${expressPath} - ${description}`);
  }

  return registeredEndpoints;
}

/**
 * Register routes for all API specifications
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Array} apiSpecs - Array of API metadata objects
 * @param {string} baseUrl - Base URL for Location headers
 * @param {Array} stateMachines - Array from discoverStateMachines()
 * @returns {Array} Array of all registered endpoints grouped by API
 */
export function registerAllRoutes(routes, apiSpecs, baseUrl, stateMachines = [], slaTypes = [], deps = {}) {
  console.log('\nRegistering API routes...');

  // Every operation in the set, for checking a call a write carries, and
  // every field naming a record of each resource, for what a delete does.
  deps = { ...deps, apiSpecs, operations: operationsOf(apiSpecs), referencesTo: referencesByTarget(apiSpecs, deps.instance.resources) };

  const allEndpoints = [];

  for (const apiSpec of apiSpecs) {
    // Pass all state machines for this domain — there may be more than one (e.g., Application + ApplicationDocument).
    // Matched by the domain each declares, not the file's name: a domain can span
    // several OpenAPI documents, and each takes the machines for its own collections.
    const domainSMs = stateMachines.filter(s => s.domain === apiSpec.domain);
    const endpoints = tagRoutesAddedBy(routes, { domain: apiSpec.domain ?? null },
      () => registerRoutes(routesFrom(routes, apiSpec.relativePath ?? apiSpec.name), apiSpec, baseUrl, domainSMs, slaTypes, deps));
    allEndpoints.push({
      apiName: apiSpec.name,
      title: apiSpec.title,
      endpoints
    });
  }

  console.log('✓ All routes registered\n');
  return allEndpoints;
}

/**
 * Where an endpoint's records are kept: as markResources found, or, for
 * metadata built without a document, under the endpoint's own path.
 *
 * @param {object} spec - Loaded API metadata
 * @param {object} endpoint
 * @returns {string}
 */
function collectionOfEndpoint(spec, endpoint) {
  return endpoint.collectionName ?? storageName(eventDomainOf(spec), endpoint.path.slice((spec.serverBasePath ?? '').length));
}

/**
 * Build a map from resource collection name to the OpenAPI item path pattern.
 * Used to generate _links.self URLs for items when a section declares links: true.
 *
 * e.g. "intake/applications/members" → "/applications/{applicationId}/members/{memberId}"
 *
 * @param {Array} apiSpecs - Array of API metadata objects from loadAllSpecs()
 * @returns {Map<string, string>}
 */
function buildResourceItemPathMap(apiSpecs) {
  const map = new Map();
  for (const spec of apiSpecs) {
    for (const endpoint of (spec.endpoints || [])) {
      if (endpoint.method.toLowerCase() !== 'get') continue;
      if (!endpoint.path.trimEnd().endsWith('}')) continue;
      const collectionName = collectionOfEndpoint(spec, endpoint);
      if (collectionName && !map.has(collectionName)) {
        map.set(collectionName, endpoint.path);
      }
    }
  }
  return map;
}

/**
 * Build a map, for each domain, from a resource's schema name to its DB
 * collection name.
 *
 * A composition names a resource by the schema its endpoints return
 * (`ApplicationMember`), as x-relationship does, and finds it in its own
 * domain: a schema name is unique only within one. Each endpoint answering
 * with a record names its schema; the collection is the one the route
 * generator stores that path's records in.
 *
 * e.g. intake: "Child" → "intake/applications/children", "Application" → "intake/applications"
 *
 * @param {Array} apiSpecs - Array of API metadata objects from loadAllSpecs()
 * @returns {Map<string, Map<string, string>>} Domain → schema name → collection
 */
function buildResourceCollectionNameMap(apiSpecs) {
  const byDomain = new Map();
  for (const spec of apiSpecs) {
    if (!byDomain.has(spec.domain)) byDomain.set(spec.domain, new Map());
    const map = byDomain.get(spec.domain);
    for (const endpoint of (spec.endpoints || [])) {
      const name = endpoint.responseSchemaRef?.match(/^#\/components\/schemas\/(.+)$/)?.[1];
      if (!name || map.has(name)) continue;
      const collectionName = collectionOfEndpoint(spec, endpoint);
      if (collectionName) map.set(name, collectionName);
    }
  }
  return byDomain;
}

/**
 * Register routes for all discovered composition files.
 *
 * For each sectionView composition that declares an endpoint, registers:
 *   GET {endpoint.path}           — section index (list of section names + hrefs)
 *   GET {endpoint.path}/:section  — section panel (primary items + includes)
 *
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Array} compositionFiles - Array from discoverCompositions()
 * @param {Array} apiSpecs - Array of API metadata (used to resolve domain base paths)
 * @returns {Array} Registered endpoint info
 */
export function registerCompositionRoutes(routes, compositionFiles = [], apiSpecs = [], deps = {}) {
  const { store, instance, stepCalls, docs = [] } = deps;
  const registeredEndpoints = [];
  const resourceItemPathMap = buildResourceItemPathMap(apiSpecs);
  // Each entry names its compositions document by path.
  const docsByPath = new Map(docs.map((d) => [d.path, d]));
  const collectionsByDomain = buildResourceCollectionNameMap(apiSpecs);
  const editablesByDomain = editableResources(apiSpecs, collectionsByDomain);

  for (const { domain, filePath, relativePath, apiPath } of compositionFiles) {
    const doc = docsByPath.get(filePath)?.content ?? {};
    const table = routesFrom(routes, relativePath ?? filePath);
    // The document core attached these compositions to, and the API loaded
    // from it — its server base, schemas and pagination.
    const apiSpec = loadedFrom(apiSpecs, apiPath);
    const basePath = apiSpec?.serverBasePath ?? '';
    const storageDomain = eventDomainOf(apiSpec ?? { domain });
    // The resources its compositions can name: its own domain's.
    const resourceCollectionNameMap = collectionsByDomain.get(domain) ?? new Map();
    const editables = editablesByDomain.get(domain) ?? new Map();
    const singletonResources = new Set([...editables].filter(([, resource]) => resource.singleton).map(([name]) => name));

    // Every route this file adds belongs to its domain. Tagged once, after
    // the loop, rather than at each of the many `addRoute` calls in it — the
    // same thing `tagRoutesAddedBy` does, without re-indenting the loop.
    const before = new Set(routes.keys());
    for (const [compositionName, composition] of Object.entries(doc.compositions || {})) {
      const endpointPath = composition.endpoint?.path;
      if (!endpointPath) continue;

      // Relative to the server, as every OpenAPI path is.
      const fullPath = `${basePath}${endpointPath}`;

      const indexExpressPath = toExpressPath(fullPath);
      const panelExpressPath = `${indexExpressPath}/:section`;
      const primaryParam = extractPrimaryParam(endpointPath);

      // parentLink: true — register the parent resource path so get-handler
      // can inject _links.{compositionName} into parent GET by ID responses.
      // Uses fullPath (with server base) because endpoint.path in the loaded
      // apiSpecs includes the server base prefix.
      if (composition.endpoint?.parentLink) {
        const parentFullPath = fullPath.replace(/\/[^/]+$/, '');
        registerParentLink(instance, parentFullPath, compositionName, fullPath);
      }

      // Merge doc-level derives so the assembler can resolve $ref expressions in views and derive fields
      const compositionWithDoc = {
        ...composition,
        derives: doc.derives || {},
      };

      // State schemas come from the built spec: applying the composition
      // overlay puts them there. The server reads built contracts, so
      // there is nothing to generate at runtime.

      // Load state defaults from the generated OpenAPI schema (empty if no state declared)
      const stateDefaults = loadStateDefaults(composition.state, apiSpec);

      const paginationDefaults = apiSpec?.pagination || {};
      const assemblerOpts = { resourceItemPathMap, resourceCollectionNameMap, singletonResources, serverBasePath: basePath, domain: storageDomain, store };

      const rootCollectionName = resourceCollectionNameMap.get(composition.resource) ?? composition.resource;

      if (composition.compositeType === 'editable') {
        // Editable — the root under its key, includes keyed by id; changed
        // with a JSON Patch through each record's own operations.
        const patchBodyRef = apiSpec?.doc?.content?.paths?.[endpointPath]?.patch
          ?.requestBody?.content?.['application/json-patch+json']?.schema?.$ref;
        const requestSchema = { relativePath: apiSpec?.doc?.relativePath, ref: patchBodyRef, schema: { $ref: patchBodyRef } };
        const editableOpts = { resources: editables, store, instance, stepCalls, primaryParam, requestSchema };
        const updateOperationId = apiSpec?.doc?.content?.paths?.[endpointPath]?.patch?.operationId;
        if (updateOperationId) registerEditableOperation(updateOperationId, composition, editableOpts);
        addRoute(table, 'GET', indexExpressPath, (request, { params }) => {
          const result = assembleEditable(composition, params, editableOpts);
          if (!result) {
            return Response.json({ code: 'NOT_FOUND', message: `${composition.resource} not found` }, { status: 404 });
          }
          return Response.json(result);
        });
        addRoute(table, 'PATCH', indexExpressPath,
          withIdempotency(createEditablePatchHandler(composition, editableOpts), { required: true }, { store }));
        for (const writeMethod of ['post', 'put', 'delete']) {
          addRoute(table, writeMethod.toUpperCase(), indexExpressPath, () =>
            Response.json({ code: 'METHOD_NOT_ALLOWED', message: 'Change this composition with PATCH' },
              { status: 405, headers: { Allow: 'GET, PATCH' } })
          );
        }

        console.log(`    GET    ${indexExpressPath} - ${compositionName} editable composition`);
        console.log(`    PATCH  ${indexExpressPath} - ${compositionName} editable composition`);
        registeredEndpoints.push(
          { method: 'GET', path: fullPath, expressPath: indexExpressPath, description: `${compositionName} editable composition` },
          { method: 'PATCH', path: fullPath, expressPath: indexExpressPath, description: `${compositionName} editable composition` }
        );
      } else if (composition.compositeType === 'sectionView') {
        // Section index
        addRoute(table, 'GET', indexExpressPath, (request, { params }) => {
          const parentId = primaryParam ? params[primaryParam] : null;
          if (parentId && !store.findById(rootCollectionName, parentId)) {
            return Response.json({ code: 'NOT_FOUND', message: `${composition.resource} "${parentId}" not found` }, { status: 404 });
          }
          const indexOpts = { ...assemblerOpts, queryParams: queryOf(request), paginationDefaults };
          const index = assembleSectionIndex(compositionWithDoc, params, indexExpressPath, stateDefaults, indexOpts);
          if (index.error) return sortErrorResponse(index.error);
          return Response.json(index);
        });

        // Section panel — passes query params through so assembleSectionPanel can
        // apply q= filtering and limit/offset pagination on the assembled items.
        addRoute(table, 'GET', panelExpressPath, (request, { params }) => {
          const parentId = primaryParam ? params[primaryParam] : null;
          if (parentId && !store.findById(rootCollectionName, parentId)) {
            return Response.json({ code: 'NOT_FOUND', message: `${composition.resource} "${parentId}" not found` }, { status: 404 });
          }
          const panelOpts = { ...assemblerOpts, queryParams: queryOf(request), paginationDefaults };
          const panel = assembleSectionPanel(compositionWithDoc, params.section, params, stateDefaults, panelOpts);
          if (!panel) {
            return Response.json({ code: 'NOT_FOUND', message: `Section "${params.section}" not found` }, { status: 404 });
          }
          if (panel.error) return sortErrorResponse(panel.error);
          return Response.json(panel);
        });

        // Pre-register 405 for write methods on the index endpoint
        for (const writeMethod of ['post', 'patch', 'put', 'delete']) {
          addRoute(table, writeMethod.toUpperCase(), indexExpressPath, () =>
            Response.json({ code: 'METHOD_NOT_ALLOWED', message: 'This endpoint is read-only' },
              { status: 405, headers: { Allow: 'GET' } })
          );
        }

        console.log(`    GET    ${indexExpressPath} - ${compositionName} section index`);
        console.log(`    GET    ${panelExpressPath} - ${compositionName} section panel`);

        registeredEndpoints.push(
          { method: 'GET', path: fullPath, expressPath: indexExpressPath, description: `${compositionName} section index` },
          { method: 'GET', path: `${fullPath}/:section`, expressPath: panelExpressPath, description: `${compositionName} section panel` }
        );
      } else {
        // Plain composition — single GET endpoint returning the root resource record
        addRoute(table, 'GET', indexExpressPath, (request, { params }) => {
          const result = assemblePlainComposition(compositionWithDoc, params, assemblerOpts);
          if (!result) {
            return Response.json({ code: 'NOT_FOUND', message: `${composition.resource} not found` }, { status: 404 });
          }
          return Response.json(result);
        });

        // Pre-register 405 for write methods
        for (const writeMethod of ['post', 'patch', 'put', 'delete']) {
          addRoute(table, writeMethod.toUpperCase(), indexExpressPath, () =>
            Response.json({ code: 'METHOD_NOT_ALLOWED', message: 'This endpoint is read-only' },
              { status: 405, headers: { Allow: 'GET' } })
          );
        }

        console.log(`    GET    ${indexExpressPath} - ${compositionName} plain composition`);

        registeredEndpoints.push(
          { method: 'GET', path: fullPath, expressPath: indexExpressPath, description: `${compositionName} plain composition` }
        );
      }

      // Register state resource routes if the composition declares state:
      if (composition.state) {
        const stateInfo = deriveStateResource(composition.state, endpointPath, storageDomain);
        if (stateInfo) {
          const stateEndpoints = registerStateRoutes(
            routes, composition, compositionName, stateInfo, stateDefaults,
            endpointPath, fullPath, basePath, { ...deps, rootCollectionName }
          );
          registeredEndpoints.push(...stateEndpoints);
        }
      }
    }
    for (const [key, entry] of routes) {
      if (!before.has(key)) entry.domain = apiSpec?.domain ?? domain;
    }
  }

  return registeredEndpoints;
}

/**
 * Load default field values for the state resource from the generated OpenAPI writable schema.
 * The built spec already carries {Name}Writable from the composition overlay,
 * so apiSpec.schemas reflects the resolved composition state schema with defaults.
 *
 * @param {Object|undefined} stateConfig - composition.state
 * @param {Object|undefined} apiSpec - Loaded API spec metadata ({ schemas, ... })
 * @returns {Object} Map of field name → default value (empty if no defaults or schema not found)
 */
function loadStateDefaults(stateConfig, apiSpec) {
  const name = stateConfig?.schema?.name;
  if (!name || !apiSpec?.schemas) return {};

  const writableSchemaName = `${name}Writable`;
  const schema = apiSpec.schemas[writableSchemaName];
  if (!schema?.properties) return {};

  const defaults = {};
  for (const [field, def] of Object.entries(schema.properties)) {
    if (def.default !== undefined) defaults[field] = def.default;
  }
  return defaults;
}

/**
 * Register GET/PUT/PATCH routes for a composition state resource.
 *
 * Generates endpoints at:
 *   GET    {stateBasePath}/{section}          — paginated list of state records for that section
 *   GET    {stateBasePath}/{section}/{itemId} — single state record (collection-backed sections)
 *   PUT    {stateBasePath}/{section}          — replace state (singleton sections)
 *   PATCH  {stateBasePath}/{section}          — partial update (singleton sections)
 *   PUT    {stateBasePath}/{section}/{itemId} — replace state for a collection item
 *   PATCH  {stateBasePath}/{section}/{itemId} — partial update for a collection item
 *
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Object} composition - Composition definition
 * @param {string} compositionName - Key name for the composition
 * @param {{ defsKey: string, pathSegment: string, collectionName: string, camelKey: string }} stateInfo
 * @param {Object} stateDefaults - Default field values from companion schema
 * @param {string} endpointPath - OpenAPI-style endpoint path (e.g. /applications/{applicationId}/review)
 * @param {string} fullPath - Absolute path including server base (e.g. /intake/applications/{applicationId}/review)
 * @param {string} basePath - Server base path (e.g. /intake)
 * @returns {Array} Registered endpoint descriptors
 */
function registerStateRoutes(routes, composition, compositionName, stateInfo, stateDefaults, endpointPath, fullPath, basePath, deps = {}) {
  const { store, rootCollectionName } = deps;
  const bindParam = extractPrimaryParam(endpointPath);
  if (!bindParam) return [];

  // Derive the parent base path: strip the last path segment from the composition endpoint
  // e.g. /applications/{applicationId}/review → /applications/{applicationId}
  const parentBase = endpointPath.replace(/\/[^/]+$/, '');
  const stateResourcePath = `${parentBase}/${stateInfo.pathSegment}`;
  const stateFullPath = `${basePath}${stateResourcePath}`;

  const stateExpressBase = toExpressPath(stateFullPath);
  const sectionPath = `${stateExpressBase}/:section`;
  const itemPath = `${stateExpressBase}/:section/:itemId`;

  // GET /{section} — paginated list of state records for that section
  addRoute(routes, 'GET', sectionPath, (request, { params }) => {
    const parent = store.findById(rootCollectionName, params[bindParam]);
    if (!parent) return Response.json({ code: 'NOT_FOUND', message: 'Parent resource not found' }, { status: 404 });

    const query = queryOf(request);
    const limit = Math.min(parseInt(query.limit) || PAGINATION_DEFAULTS.limitDefault, STATE_RECORDS_LIMIT_MAX);
    const offset = parseInt(query.offset) || 0;
    return Response.json(listStateRecords(stateInfo.collectionName, bindParam, params[bindParam], params.section, { limit, offset }, store));
  });

  // GET /{section}/{itemId} — single state record
  addRoute(routes, 'GET', itemPath, (request, { params }) => {
    const record = findStateRecord(stateInfo.collectionName, bindParam, params[bindParam], params.section, params.itemId, store);
    if (!record) return Response.json({ code: 'NOT_FOUND', message: 'State record not found' }, { status: 404 });
    return Response.json(record);
  });

  // PUT/PATCH /{section} — singleton write
  for (const method of ['put', 'patch']) {
    addRoute(routes, method.toUpperCase(), sectionPath, async (request, { params }) => {
      const parent = store.findById(rootCollectionName, params[bindParam]);
      if (!parent) return Response.json({ code: 'NOT_FOUND', message: 'Parent resource not found' }, { status: 404 });
      const sent = await jsonBody(request);
      const body = method === 'put' ? { ...stateDefaults, ...sent } : sent;
      return Response.json(upsertStateRecord(stateInfo.collectionName, bindParam, params[bindParam], params.section, null, body, store));
    });
  }

  // PUT/PATCH /{section}/{itemId} — collection item write
  for (const method of ['put', 'patch']) {
    addRoute(routes, method.toUpperCase(), itemPath, async (request, { params }) => {
      const parent = store.findById(rootCollectionName, params[bindParam]);
      if (!parent) return Response.json({ code: 'NOT_FOUND', message: 'Parent resource not found' }, { status: 404 });
      const sent = await jsonBody(request);
      const body = method === 'put' ? { ...stateDefaults, ...sent } : sent;
      return Response.json(upsertStateRecord(stateInfo.collectionName, bindParam, params[bindParam], params.section, params.itemId, body, store));
    });
  }

  console.log(`    GET    ${sectionPath} - ${compositionName} state list`);
  console.log(`    GET    ${itemPath} - ${compositionName} state item`);
  console.log(`    PUT    ${sectionPath} - ${compositionName} state replace`);
  console.log(`    PATCH  ${sectionPath} - ${compositionName} state update`);
  console.log(`    PUT    ${itemPath} - ${compositionName} state item replace`);
  console.log(`    PATCH  ${itemPath} - ${compositionName} state item update`);

  return [
    { method: 'GET',   path: `${stateFullPath}/{section}`,          expressPath: sectionPath, description: `${compositionName} state list` },
    { method: 'GET',   path: `${stateFullPath}/{section}/{itemId}`,  expressPath: itemPath,    description: `${compositionName} state item` },
    { method: 'PUT',   path: `${stateFullPath}/{section}`,          expressPath: sectionPath, description: `${compositionName} state replace` },
    { method: 'PATCH', path: `${stateFullPath}/{section}`,          expressPath: sectionPath, description: `${compositionName} state update` },
    { method: 'PUT',   path: `${stateFullPath}/{section}/{itemId}`,  expressPath: itemPath,    description: `${compositionName} state item replace` },
    { method: 'PATCH', path: `${stateFullPath}/{section}/{itemId}`,  expressPath: itemPath,    description: `${compositionName} state item update` },
  ];
}

/**
 * The API the mock loaded from a document core reports something attaches to.
 *
 * Its `serverBasePath` is where the mock serves that document — the mock's
 * own choice of server — so a transition, composition or ruleset served from
 * it sits beside the rest of the document's routes.
 *
 * @param {object[]} apiSpecs
 * @param {string|null} api - An OpenAPI document's path, as `extract` names it
 * @returns {object|undefined}
 */
function loadedFrom(apiSpecs, api) {
  return api ? apiSpecs.find((spec) => spec.doc?.path === api) : undefined;
}

/**
 * The 200 response schema the API declares for an action's endpoint, with the
 * resolver for its refs: what an action's `response.payload` is fitted to.
 *
 * @param {object|undefined} api - The loaded API the machine's resource is in
 * @param {string} path - The action's path in that API, e.g. /transcripts/{transcriptId}/request-credentials
 * @returns {{ schema: object, follow: Function }|null}
 */
function actionResponseSchema(api, path) {
  const schema = api?.doc?.content?.paths?.[path]?.post?.responses?.['200']?.content?.['application/json']?.schema;
  return schema ? { schema, follow: api.resolve?.schema ?? ((x) => x) } : null;
}

/**
 * Register state machine RPC routes (e.g., POST /tasks/:taskId/claim).
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Array} stateMachines - Array from discoverStateMachines()
 * @param {Array} apiSpecs - Array of API metadata objects
 * @returns {Array} Array of registered RPC endpoint info
 */
export function registerStateMachineRoutes(routes, stateMachines, apiSpecs, slaTypes = [], deps = {}) {
  const registeredEndpoints = [];

  for (const sm of stateMachines) {
    // The resource core says the machine governs: the one in its domain named
    // for its object.
    if (!sm.resource) {
      console.warn(`  No resource found for "${sm.domain}/${sm.object}" — skipping state machine routes`);
      continue;
    }

    // Served at the base the mock serves the machine's API at, like the rest of it.
    const loaded = loadedFrom(apiSpecs, sm.apiPath);
    const serverBase = loaded?.serverBasePath ?? '';
    const basePath = `${serverBase}${sm.resource.paths.item}`; // e.g., /workflow/tasks/{taskId}
    const paramName = sm.resource.item.parameter;

    // Kept where the resource's records are, as its routes keep them
    const collectionName = storageName(eventDomainOf(loaded ?? { domain: sm.domain }), sm.resource.paths.collection);

    console.log(`  Registering state machine routes for ${sm.domain}/${sm.object}...`);

    const entries = (sm.machine.actions ?? []).map(op => ({
      id: op.id,
      from: op.transition?.from,
      to: op.transition?.to
    }));

    // Deduplicate by id — same operation id may appear with different from-states
    // (e.g., escalate from pending vs in_progress). Register the route once; the runner
    // iterates all matching operations to find the right one for the current state.
    const seenIds = new Set();

    for (const entry of entries) {
      if (seenIds.has(entry.id)) continue;
      seenIds.add(entry.id);

      const rpcPath = `${basePath}/${entry.id}`;
      const expressPath = convertPathFormat(rpcPath);

      const domainSlaTypes = slaTypesOfDomain(slaTypes, sm.domain);
      const handler = createTransitionHandler(
        collectionName,
        sm.stateMachine,
        entry.id,
        paramName,
        domainSlaTypes,
        sm.machine,
        deps,
        actionResponseSchema(loaded, `${sm.resource.paths.item}/${entry.id}`)
      );

      // The operation id the API declares for the action's path, which routing
      // and Arazzo name it by; the action's id when the API declares none.
      const declared = loaded?.doc?.content?.paths?.[`${sm.resource.paths.item}/${entry.id}`]?.post?.operationId;
      addRoute(routesFrom(routes, sm.relativePath ?? `${sm.domain} state machine`), 'POST', expressPath, handler, {
        operationId: declared ?? entry.id,
        description: `${entry.id}: ${entry.from} → ${entry.to ?? '(in-place)'}`,
        domain: sm.domain ?? null,
      });

      registeredEndpoints.push({
        method: 'POST',
        path: rpcPath,
        expressPath,
        description: `${entry.id}: ${entry.from} → ${entry.to ?? '(in-place)'}`,
        trigger: entry.id
      });

      console.log(`    POST   ${expressPath} - ${entry.id}: ${entry.from} → ${entry.to ?? '(in-place)'}`);
    }
  }

  return registeredEndpoints;
}

/**
 * Where the mock serves a ruleset's endpoint: the path of the operation the
 * build generated for it (x-relationship type `ruleset`), after the server
 * base the mock serves that API at, as every other operation of the API is.
 * Null when no loaded API documents the ruleset.
 *
 * @param {object[]} apiSpecs - Loaded APIs, each with `serverBasePath` and `doc`
 * @param {string} domain
 * @param {string} ruleset
 * @returns {string|null}
 */
function rulesetRoute(apiSpecs, domain, ruleset) {
  for (const api of apiSpecs) {
    for (const [path, item] of Object.entries(api.doc?.content?.paths ?? {})) {
      const marker = item?.post?.['x-relationship'];
      if (marker?.type === 'ruleset' && marker.domain === domain && marker.id === ruleset) {
        return `${api.serverBasePath ?? ''}${path}`;
      }
    }
  }
  return null;
}

/**
 * Index compiled decision graphs by the domain and ruleset each came from
 * (`intake/interviewFlags`): a ruleset's name is a name in its domain.
 *
 * Takes the graphs themselves, which is what setup.js produces from
 * `generate(docs, 'graph')`. A compiled graph names its own domain and
 * ruleset, so nothing needs to carry them alongside.
 *
 * @param {Array<Object>} graphs - Compiled graphs
 * @returns {Record<string, Object>} `domain/ruleset` to its graph
 */
export function buildRulesIndex(graphs = []) {
  return Object.fromEntries(graphs.map((graph) => [`${graph.domain}/${graph.ruleset}`, graph]));
}

/**
 * Register rules evaluation routes from discovered *-rules.yaml files.
 *
 * Only rulesets that declare an `endpoint:` block get an HTTP route. It's
 * served where the API the build generated for it is served
 * (`rulesetRoute`), so it sits under the domain's address whatever that is;
 * with no such API loaded, at `/{domain}` and the path the ruleset declares.
 *
 * @param {Map<string, object>} routes - Route table to populate
 * @param {Array<{ domain: string, filePath: string, rulesets: { name: string, path: string }[] }>} rulesFiles - From `extract(docs, 'rules')`
 * @param {Array<Object>} apiSpecs - Loaded APIs, among them the rules APIs the build generated
 * @param {Array<Object>} graphs - Compiled graphs
 * @returns {Array<{ method: string, path: string, description: string }>}
 */
export function registerRulesRoutes(routes, rulesFiles = [], apiSpecs = [], graphs = []) {
  const byRuleset = buildRulesIndex(graphs);
  const registeredEndpoints = [];

  for (const { domain, rulesets = [], relativePath, filePath } of rulesFiles) {
    const table = routesFrom(routes, relativePath ?? filePath ?? `${domain} rules`);
    for (const { name: rulesetName, path: declaredPath } of rulesets) {
      const graph = byRuleset[`${domain}/${rulesetName}`];
      if (!graph) continue;
      const fullPath = rulesetRoute(apiSpecs, domain, rulesetName) ?? declaredPath;

      addRoute(table, 'POST', fullPath, async (request) => {
        const nodes = evaluate(graph, await jsonBody(request));
        const result = {};
        for (const [name, node] of Object.entries(nodes)) {
          if (node.type !== 'output') continue;
          const { type: _type, ...rest } = node;
          result[name] = rest;
        }
        return Response.json(result);
      }, { domain });

      registeredEndpoints.push({ method: 'POST', path: fullPath, description: `Evaluate ${rulesetName}` });
      console.log(`  POST   ${fullPath} - Evaluate ${rulesetName} (rules)`);
    }
  }

  return registeredEndpoints;
}
