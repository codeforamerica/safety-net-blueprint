/**
 * Shared utility for emitting CloudEvents 1.0 domain events.
 *
 * Constructs the CloudEvents envelope, persists it to the shared events
 * collection, and broadcasts it over the SSE event bus.
 *
 * Event type follows the convention:
 *   {domain}.{object}.{action}
 * and its CloudEvents `source` is where it's from (sourceOf).
 */

import { withoutEngineFields } from './sla-engine.js';

/**
 * Where the event log is kept: the platform's `/events`, under its domain, as
 * every collection is (collection-utils.js storageName), so `GET
 * /platform/events` reads what is saved here.
 */
export const EVENTS_COLLECTION = 'platform/events';

/**
 * Where an event the system sends is from: the set's `events.source`, from the
 * manifest of the build being served, followed by the API or context sending
 * it (`https://example.com/tickets`), or that path alone (`/tickets`) when the set
 * gives none.
 *
 * @param {object|null} instance - The mock (instance.js)
 * @param {string} path - The API's base path or the context's name, such as `/tickets` or `tickets`
 * @returns {string}
 */
export function sourceOf(instance, path) {
  const within = String(path).replace(/^\/+/, '');
  const base = instance?.events?.source;
  return base ? `${base}${within}` : `/${within}`;
}

/**
 * Emit a pre-built CloudEvents 1.0 envelope directly to the event bus.
 * Used by POST /platform/events to inject externally-sourced domain events
 * (e.g., events from other domains during integration testing).
 *
 * Unlike emitEvent (which constructs the type from domain/object/action),
 * this function stores the envelope as-is, preserving the caller-supplied id
 * so injected events can be correlated with external systems.
 *
 * @param {Object} envelope - CloudEvents 1.0 object with at minimum `type` and `specversion`
 * @param {object} instance - The mock sending it (instance.js): its store keeps
 *   the event and its bus broadcasts it
 * @returns {Object} The stored event record
 */
export function emitEventEnvelope(envelope, instance) {
  const { store } = instance;
  const record = withoutAbsent({
    specversion: '1.0',
    datacontenttype: 'application/json',
    ...envelope,
    // The record an event carries, as a client would read it.
    ...(envelope.data !== undefined ? { data: withoutEngineFields(envelope.data) } : {}),
    id: envelope.id || crypto.randomUUID(),
    time: envelope.time || new Date().toISOString(),
    partitionkey: envelope.partitionkey ?? partitionKeyOf(envelope.type, envelope.subject, envelope.data, instance),
  });
  // Every event is logged, timer requests and cancellations too: they are the
  // platform domain's events, and the log is every domain's
  // (platform-events-openapi.yaml).
  saveEvent(store, record);
  instance.bus.emit('domain-event', record);
  return record;
}

/**
 * Save an event as it is. An event is a record of something that happened, not
 * a resource, so the store adds no id and no timestamps of its own. A store
 * written before `append` existed falls back to `insertResource`, whose events
 * keep the timestamps it adds.
 */
function saveEvent(store, record) {
  if (typeof store.append === 'function') store.append(EVENTS_COLLECTION, record);
  else store.insertResource(EVENTS_COLLECTION, record);
}

// The optional CloudEvents attributes, which the events contract has an event
// leave out when it has no value for them rather than carry as null.
const OPTIONAL_ATTRIBUTES = ['traceparent', 'causationid', 'partitionkey', 'authid', 'authtype', 'data'];

/**
 * The CloudEvents partitionkey the mock gives an event: the id of the record at
 * the top of the one it's about — an income's events, its application's id; an
 * application's, its own. CloudEvents leaves the key to the producer; this is
 * the mock's choice. None for an event about no resource the APIs serve.
 */
function partitionKeyOf(type, subject, data, { store, eventOwners: owners }) {
  const parts = String(type ?? '').split('.');
  if (parts.length < 3 || !subject) return null;
  let owner = owners.get(parts.slice(-3, -1).join('.'));
  if (!owner) return null;
  let id = subject;
  let record = store?.findById?.(owner.collection, id) ?? data;
  while (owner?.parent) {
    const above = record?.[owner.parentField];
    if (!above) break;
    id = above;
    owner = owners.get(owner.parent);
    record = owner ? store?.findById?.(owner.collection, id) : null;
  }
  return id;
}

function withoutAbsent(envelope) {
  const out = { ...envelope };
  for (const name of OPTIONAL_ATTRIBUTES) {
    if (out[name] === null || out[name] === undefined) delete out[name];
  }
  return out;
}

// Roles that map to a non-user authtype value.
const NON_USER_AUTHTYPES = new Set(['system', 'service_account', 'api_key', 'unauthenticated', 'unknown']);

/**
 * The CloudEvents auth context for a caller: who acted, and what kind of actor
 * they are. The kind comes from a role naming one; a caller with none is a user,
 * except the mock's own `system` caller. Empty when there is no caller, since
 * the events contract requires `authtype` whenever `authid` is present.
 *
 * @param {string|null} callerId
 * @param {string[]} [callerRoles]
 * @returns {{ authid?: string, authtype?: string }}
 */
export function authContext(callerId, callerRoles = []) {
  if (!callerId) return {};
  const named = (callerRoles || []).find(role => NON_USER_AUTHTYPES.has(role));
  return { authid: callerId, authtype: named ?? (callerId === 'system' ? 'system' : 'user') };
}

/**
 * Emit a domain event.
 *
 * @param {Object} options
 * @param {string} options.domain        - Domain name (e.g., 'workflow')
 * @param {string} options.object        - Object name, singular lowercase (e.g., 'task')
 * @param {string} options.action        - Action verb (e.g., 'created', 'claimed')
 * @param {string} options.resourceId    - UUID of the affected resource
 * @param {string} options.source        - Domain base path (e.g., '/workflow')
 * @param {Object|null} [options.data]   - Event payload. Left out when null.
 * @param {string|null} [options.callerId]     - X-Caller-Id from request header
 * @param {string[]}    [options.callerRoles]  - X-Caller-Roles parsed array (used to derive authtype)
 * @param {string|null} [options.traceparent]  - W3C traceparent header, if present
 * @param {string|null} [options.causationid]  - CloudEvents causation extension: id of the triggering event
 * @param {string|null} [options.now]    - ISO timestamp. Defaults to current time.
 * @param {object} options.instance      - The mock sending it (instance.js)
 * @returns {Object} The stored event record
 */
export function emitEvent({ domain, object, action, resourceId, subject, source, data = null, callerId = null, callerRoles = [], traceparent = null, causationid = null, now = null, instance }) {
  const timestamp = now || new Date().toISOString();
  // The domain as declared, hyphens and all; the resource already in snake_case.
  const normalizedDomain = domain;
  const normalizedObject = object;
  // An empty domain would produce ".application.created" — a CloudEvents type
  // with a leading dot and no domain, which nothing can subscribe to. An API
  // with no context has no domain to contribute, so the segment is left out
  // rather than emitted empty (#448).
  const type = [normalizedDomain, normalizedObject, action].filter(Boolean).join('.');

  const envelope = withoutAbsent({
    specversion: '1.0',
    id: crypto.randomUUID(),
    type,
    source: sourceOf(instance, source || domain),
    subject: subject ?? resourceId,
    time: timestamp,
    datacontenttype: 'application/json',
    traceparent,
    causationid,
    partitionkey: partitionKeyOf(type, subject ?? resourceId, data, instance),
    ...authContext(callerId, callerRoles),
    // The record an event carries, as a client would read it.
    data: withoutEngineFields(data),
  });

  saveEvent(instance.store, envelope);
  instance.bus.emit('domain-event', envelope);
  return envelope;
}
