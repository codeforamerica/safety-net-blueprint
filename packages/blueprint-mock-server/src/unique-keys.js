/**
 * A resource's unique keys, `x-unique-keys` on its schema (core's
 * defs/extensions.yaml): a record is refused when its values in a key's
 * fields equal an existing record's, and both match the key's `where`, as a
 * partial unique index works in a database.
 *
 * Values are compared the same way for every key, so that two that differ
 * only in how they're written match: text is trimmed, runs of spaces made
 * one, and case ignored; a date-time is the instant it names; an object's keys
 * may come in any order. A field holding an operation call, the
 * `OperationCall` shape, is compared by what the call does: its operation,
 * its path and query parameters in any order, and its body, but not headers
 * or cookies, which are about how a request is sent. In a JSON Patch, the id
 * of each record an `add` puts in, which no record has yet, is compared by
 * its order of appearance, wherever the patch names it, so the same new record
 * proposed again under a freshly chosen id matches. A record a patch only
 * proposed, as an open or turned-down suggestion's, was never made, so its
 * ids still name no record.
 */

import { evaluateCEL } from '@codeforamerica/blueprint-core/cel';
import { callsIn } from './operation-calls.js';
import { isPatchCall } from './carried-patches.js';

const DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

/**
 * The unique keys a resource's schema declares.
 *
 * @param {object} schema - The resource's schema, as its responses give it
 * @param {(schema: *) => *} follow - Resolves a ref
 * @returns {Array<{ fields: string[], where?: string }>}
 */
export function uniqueKeysOf(schema, follow = (x) => x) {
  return follow(schema)?.['x-unique-keys'] ?? [];
}

/** A value as it is compared: two that differ only in case or spacing are the same. */
function normalized(value) {
  if (typeof value === 'string') {
    const text = value.trim().replace(/\s+/g, ' ');
    if (DATE_TIME.test(text)) {
      const time = new Date(text);
      if (!Number.isNaN(time.getTime())) return time.toISOString();
    }
    return text.toLowerCase();
  }
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => [k, normalized(value[k])]));
  }
  return value;
}

/** Whether a value is a record's fields: an object, not a list. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A patch with the ids of the records its `add`s put in replaced by their
 * order of appearance, wherever it names them, in a path or a value. A record
 * is put in under the last segment of its `add`'s path, or with an `id` of
 * its own; either is new when no record has it.
 */
function withCreatedIdsInOrder(patch, exists) {
  if (!Array.isArray(patch)) return patch;
  const created = new Set(patch
    .filter((change) => change?.op === 'add' && isObject(change.value))
    .flatMap((change) => [String(change.path ?? '').split('/').pop(), change.value.id])
    .filter((id) => typeof id === 'string' && id !== '' && id !== '-' && !exists(id)));
  if (created.size === 0) return patch;
  const order = new Map();
  const ordinal = (id) => {
    if (!order.has(id)) order.set(id, `new-${order.size + 1}`);
    return order.get(id);
  };
  const swap = (value) => {
    if (typeof value === 'string') return created.has(value) ? ordinal(value) : value;
    if (Array.isArray(value)) return value.map(swap);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v)]));
    return value;
  };
  return patch.map((change) => Object.fromEntries(Object.entries(change).map(([k, v]) => [k,
    k === 'path' || k === 'from'
      ? v.split('/').map((part) => (created.has(part) ? ordinal(part) : part)).join('/')
      : swap(v)])));
}

/** What an operation call does, as it's compared. */
function callIdentity(call, exists) {
  const { operationId, parameters = [], requestBody } = call ?? {};
  // Parameters in a fixed order, so the same arguments listed differently match.
  const ordered = parameters.filter((p) => p.in === 'path' || p.in === 'query').sort((a, b) =>
    `${a.in}\u0000${a.name}`.localeCompare(`${b.in}\u0000${b.name}`));
  const payload = isPatchCall(call) ? withCreatedIdsInOrder(requestBody.payload, exists) : requestBody?.payload;
  return { operationId, parameters: ordered, payload };
}

/** The value at a dotted field path. */
const valueAt = (record, field) => field.split('.').reduce((node, key) => (node && typeof node === 'object' ? node[key] : undefined), record);

/** Whether a record counts for a key: its where is true for it. */
function counts(key, record) {
  if (!key.where) return true;
  try {
    return evaluateCEL(key.where, { item: record }) === true;
  } catch {
    // A field the record doesn't have is CEL's "no such key": it doesn't match.
    return false;
  }
}

/** A record's values in a key's fields, as they're compared. */
function keyValue(key, record, schema, follow, exists) {
  const calls = new Set(callsIn(record, schema, follow).map(({ field }) => field));
  return JSON.stringify(key.fields.map((field) =>
    normalized(calls.has(field) ? callIdentity(valueAt(record, field), exists) : valueAt(record, field))));
}

/**
 * The existing record a new or changed one repeats, by any of its keys, and
 * which key: null when it repeats none.
 *
 * @param {object} record - As it would be stored
 * @param {object[]} existing - The resource's other records
 * @param {object} schema - The resource's schema
 * @param {(schema: *) => *} follow - Resolves a ref
 * @param {(id: string) => boolean} exists - Whether a record has an id, in any collection
 * @returns {{ repeats: object, key: { fields: string[], where?: string } }|null}
 */
export function repeatedRecord(record, existing, schema, follow = (x) => x, exists = () => false) {
  for (const key of uniqueKeysOf(schema, follow)) {
    if (!counts(key, record)) continue;
    const value = keyValue(key, record, schema, follow, exists);
    const repeats = existing.find((other) => other.id !== record.id && counts(key, other) && keyValue(key, other, schema, follow, exists) === value);
    if (repeats) return { repeats, key };
  }
  return null;
}

/**
 * Whether a record has an id, in any of a store's collections, read once
 * when first asked.
 *
 * @param {{ snapshot: () => Object<string, Object[]> }} store
 * @returns {(id: string) => boolean}
 */
export function idsInStore(store) {
  let ids = null;
  return (id) => {
    ids ??= new Set(Object.values(store.snapshot()).flatMap((records) => records.map((record) => record.id)));
    return ids.has(id);
  };
}
