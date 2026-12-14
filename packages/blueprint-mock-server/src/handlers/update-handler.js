/**
 * Handler for PATCH /resources/{id} (store.update)
 */

import { createErrorResponse } from '../validator.js';
import { extractPrimaryParam, capitalize, eventDomainOf } from '../collection-utils.js';
import { emitEvent } from '../emit-event.js';
import { extractAuthContext, extractCallerRoles, callerHeader, traceparentOf, causationOf, areSystemRoles } from '../auth-context.js';
import { extractExpandFields, applyExpand, extractLinksFields, applyLinks, extractDerivedFields, applyDerivedFields, changedReadOnlyFields } from './expand-utils.js';
import { assertFetchShaped, readJsonBody } from '../http/request.js';
import { missingReferences, parentsOf } from '../references.js';
import { withoutEngineFields } from '../sla-engine.js';

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  if (typeof a === 'object' && !Array.isArray(a)) {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(k => deepEqual(a[k], b[k]));
  }
  return false;
}

export function buildChanges(before, after) {
  const excluded = new Set(['id', 'createdAt', 'updatedAt']);
  const changes = [];

  function diffPaths(b, a, prefix) {
    const allKeys = new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]);
    for (const key of allKeys) {
      if (!prefix && excluded.has(key)) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      const beforeVal = b?.[key] ?? null;
      const afterVal = a?.[key] ?? null;
      if (deepEqual(beforeVal, afterVal)) continue;
      if (beforeVal && afterVal && typeof beforeVal === 'object' && !Array.isArray(beforeVal)
          && typeof afterVal === 'object' && !Array.isArray(afterVal)) {
        diffPaths(beforeVal, afterVal, path);
      } else {
        changes.push({ field: path, before: beforeVal, after: afterVal });
      }
    }
  }

  diffPaths(before, after, '');
  return changes;
}

/**
 * Create store.update handler for a resource
 * @param {Object} apiMetadata - API metadata from OpenAPI spec
 * @param {Object} endpoint - Endpoint metadata
 * @param {Object|null} stateMachine - State machine contract
 * @returns {(request: Request, ctx: object) => Promise<Response>}
 */
export function createUpdateHandler(apiMetadata, endpoint, stateMachine = null, slaTypes = [], machine = null, { store, instance } = {}) {
  const paramName = extractPrimaryParam(endpoint.path) ?? 'id';
  // The resource updated, in the API's model, for the records it's under.
  const model = apiMetadata.doc?.model;
  const written = model?.resources.find((r) => r.name && r.name === endpoint.resource?.name);
  return async (request, ctx = {}) => {
    const { params = {}, body: bodyOverride } = ctx;
    const { pathname } = new URL(assertFetchShaped(request, 'createUpdateHandler').url);
    try {
      const httpStub = instance.stubs.matchAndPopHttp(request.method, pathname);
      if (httpStub) {
        return Response.json(httpStub.response?.body ?? {}, { status: httpStub.response?.status ?? 200 });
      }

      const requestBody = bodyOverride !== undefined ? bodyOverride : (await readJsonBody(request)).value;

      let resourceId = params[paramName] || params.id;

      if (resourceId === 'me') {
        const auth = extractAuthContext(request);
        if (!auth) {
          return Response.json({
            code: 'UNAUTHORIZED',
            message: 'Authentication required'
          }, { status: 401 });
        }
        resourceId = auth.userId;
      }

      // Check if resource exists
      const existing = store.findById(endpoint.collectionName, resourceId);
      if (!existing) {
        return Response.json({
          code: 'NOT_FOUND',
          message: `${capitalize(paramName.replace(/Id$/, ''))} not found`
        }, { status: 404 });
      }

      // Check if request body is an object (400 for malformed request)
      if (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody)) {
        return Response.json({
          code: 'BAD_REQUEST',
          message: 'Request body must be a JSON object',
          details: [{ field: 'body', message: 'must be object' }]
        }, { status: 400 });
      }

      // Check minProperties requirement for PATCH (at least 1 field)
      if (Object.keys(requestBody).length === 0) {
        return Response.json({
          code: 'BAD_REQUEST',
          message: 'Request body must contain at least one field to update',
          details: [{ field: 'body', message: 'minProperties: 1' }]
        }, { status: 400 });
      }

      // A client may not change a field the server sets (readOnly). Only the
      // server's own calls may — a state machine acting as the system, marked
      // by asSystem; a client sending the system role in X-Caller-Roles is a
      // client.
      if (!areSystemRoles(extractCallerRoles(request))) {
        const fixed = changedReadOnlyFields(requestBody, endpoint.responseSchema, apiMetadata.resolve?.schema, existing);
        if (fixed.length > 0) {
          return Response.json({
            code: 'VALIDATION_ERROR',
            message: `${fixed.join(', ')} ${fixed.length === 1 ? 'is' : 'are'} read-only: the server sets ${fixed.length === 1 ? 'it' : 'them'}.`,
            details: fixed.map((field) => ({ field, message: 'read-only' })),
          }, { status: 422 });
        }
      }

      // The change is checked against the update schema, as the client sent
      // it: a closed update schema allows only the fields it names, and never
      // the record's id or timestamps.
      if (endpoint.requestSchema) {
        const { valid, errors } = instance.schemas.validate(
          requestBody,
          endpoint.requestSchema,
          `${endpoint.collectionName}-update`,
          { relativePath: apiMetadata.relativePath, ref: endpoint.requestSchemaRef }
        );

        if (!valid) {
          return Response.json(createErrorResponse(errors, 422), { status: 422 });
        }
      }

      // Only the ids the client sent: one already stored was checked when it was written.
      const missing = missingReferences(requestBody, endpoint.requestSchema, apiMetadata.resolve?.schema, store, {
        parents: parentsOf(written, params, model?.resources), resources: model?.resources, schemas: apiMetadata.schemas, domain: eventDomainOf(apiMetadata), instance,
      });
      if (missing.length > 0) {
        return Response.json(createErrorResponse(missing, 422), { status: 422 });
      }

      // And the record it leaves is checked against the resource's own schema,
      // as the API would return it: related records the contract shows
      // expanded, its derived fields, and none of the engine's own. A null the
      // client didn't send is a placeholder from when the record was made, and
      // is left out.
      if (endpoint.responseSchema) {
        const clientFields = new Set(Object.keys(requestBody));
        let record = withoutEngineFields(Object.fromEntries(
          Object.entries({ ...existing, ...requestBody }).filter(([k, v]) => v !== null || clientFields.has(k))
        ));
        const follow = apiMetadata.resolve?.schema;
        const expand = extractExpandFields(endpoint.responseSchema, follow, instance.resources, eventDomainOf(apiMetadata));
        const links = extractLinksFields(endpoint.responseSchema, follow, instance.resources, eventDomainOf(apiMetadata));
        const derived = extractDerivedFields(endpoint.responseSchema, follow);
        if (expand.length > 0) record = applyExpand(record, expand, store.findById);
        if (links.length > 0) record = applyLinks(record, links, (c, id) => store.findById(c, id), instance.resources);
        if (derived.length > 0) record = applyDerivedFields(record, derived);
        const { valid, errors } = instance.schemas.validate(
          record,
          endpoint.responseSchema,
          `${endpoint.collectionName}-record`,
          { relativePath: apiMetadata.relativePath, ref: endpoint.responseSchemaRef }
        );

        if (!valid) {
          return Response.json(createErrorResponse(errors, 422), { status: 422 });
        }
      }

      // Snapshot existing state before any mutations
      const existingSnapshot = { ...existing };

      // Update in database (database manager handles deep merge and updatedAt timestamp)
      const updated = store.update(endpoint.collectionName, resourceId, requestBody);

      // The fields this update changed, for its event
      const changes = buildChanges(existingSnapshot, updated);

      // Emit updated event with complete field-level diff
      if (endpoint.resource) try {
        const domain = eventDomainOf(apiMetadata);
        const object = endpoint.resource.eventName;
        emitEvent({
          instance,
          domain,
          object,
          action: 'updated',
          resourceId,
          source: apiMetadata.serverBasePath,
          data: { changes },
          callerId: callerHeader(request, 'x-caller-id'),
          callerRoles: extractCallerRoles(request),
          traceparent: traceparentOf(request),
          causationid: causationOf(request),
          now: updated.updatedAt,
        });
      } catch (eventError) {
        console.error('Failed to emit updated event:', eventError.message);
      }

      const expandFields = extractExpandFields(endpoint.responseSchema, apiMetadata.resolve?.schema, instance.resources, eventDomainOf(apiMetadata));
      const linksFields = extractLinksFields(endpoint.responseSchema, apiMetadata.resolve?.schema, instance.resources, eventDomainOf(apiMetadata));
      const derivedFields = extractDerivedFields(endpoint.responseSchema, apiMetadata.resolve?.schema);
      let responseBody = expandFields.length > 0 ? applyExpand(updated, expandFields, store.findById) : updated;
      if (linksFields.length > 0) responseBody = applyLinks(responseBody, linksFields, (c, id) => store.findById(c, id), instance.resources);
      if (derivedFields.length > 0) responseBody = applyDerivedFields(responseBody, derivedFields);
      return Response.json(responseBody);
    } catch (error) {
      console.error('Update handler error:', error);
      return Response.json({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        details: [{ message: error.message }]
      }, { status: 500 });
    }
  };
}

