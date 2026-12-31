/**
 * Contract navigation helpers used only by the explorer.
 *
 * These moved out of blueprint-core when its surface collapsed to the five
 * pipeline verbs. None of them is part of resolving or validating a contract
 * set — they read a already-loaded document set to render documentation:
 *
 *   buildEventIndex        who emits and who subscribes to each event type
 *   findSpecRelativePaths  where a field sits relative to its root schema
 *
 * Both take Docs. Following a `$ref` is the Doc's own job — `refs()` already
 * indexes every reference in the document and resolves the local ones to the
 * node they point at, so nothing here reimplements a pointer walk.
 */

import { resolve } from 'path';
import yaml from 'js-yaml';
import { emittedTypes, stateMachineView } from './state-machine-docs/walk.js';

/**
 * A Doc lists its refs (`doc.refs`); enumerating paths looks one up once per
 * property, so they're indexed by the ref as written, once per Doc, here. A
 * Doc is replaced, never mutated, so a stale entry cannot outlive the content
 * it describes.
 *
 * @type {WeakMap<object, Map<string, object>>}
 */
const refIndexes = new WeakMap();

function refsFor(doc) {
  let refs = refIndexes.get(doc);
  if (!refs) {
    refs = new Map(doc.refs.map((entry) => [entry.ref, entry]));
    refIndexes.set(doc, refs);
  }
  return refs;
}

/**
 * A schema node with any local `$ref` followed.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {object} schema
 * @returns {object} The node itself when it is not a ref, or when the ref
 *   points outside this document
 */
function resolveNode(doc, schema) {
  if (!schema?.$ref) return schema;
  return refsFor(doc).get(schema.$ref)?.target ?? schema;
}

/**
 * Every property declared by a schema, including those it composes in.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {object} schema
 * @returns {Record<string, object>}
 */
function collectProps(doc, schema) {
  const props = {};
  if (!schema) return props;

  for (const combinator of ['allOf', 'oneOf', 'anyOf']) {
    for (const sub of (schema[combinator] || [])) {
      Object.assign(props, collectProps(doc, resolveNode(doc, sub)));
    }
  }

  if (schema.properties) Object.assign(props, schema.properties);
  return props;
}

/**
 * Enumerate every reachable path within an object schema.
 *
 * Array items are denoted with `[]` (e.g. `members[].dateOfBirth`). Circular
 * references are detected with a WeakSet and skipped.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc - The document the
 *   schema belongs to, for following its refs
 * @param {object} schema
 * @param {string} prefix - Path prefix to prepend, e.g. `application`
 * @returns {{ path: string, schema: object }[]}
 */
function getPathsForObject(doc, schema, prefix = '') {
  const results = [];
  walkObject(doc, schema, prefix, results, new WeakSet());
  return results;
}

/**
 * Build a cross-domain event index from state machine documents.
 *
 * Takes Docs rather than parsed YAML so it can walk `model()`, where an
 * emit nested inside a branch is reachable by plain recursion.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} stateMachines
 * @returns {{ emitters: Record<string, { domain, object, action }>, reactors: Record<string, Array<{ domain, object, trigger }>>, subscribers: Record<string, Array<{ domain, object }>>, timerCallbacks: Set<string> }}
 *   `reactors` holds the machines that send an event when they receive
 *   another (`trigger`), rather than from an action.
 *   `timerCallbacks` holds the events a machine asks the timer service to send
 *   back — the `callback.event` of a timer request, however it is made.
 */
export function buildEventIndex(stateMachines) {
  const emitters = {};
  const reactors = {};
  const subscribers = {};
  const timerCallbacks = new Set();
  const findCallbacks = (node) => {
    if (Array.isArray(node)) return node.forEach(findCallbacks);
    if (!node || typeof node !== 'object') return;
    if (typeof node.callback?.event === 'string') timerCallbacks.add(node.callback.event);
    Object.values(node).forEach(findCallbacks);
  };

  for (const doc of stateMachines) {
    const sm = stateMachineView(doc);

    for (const machine of sm.machines) {
      for (const op of (machine.actions || [])) {
        for (const eventType of emittedTypes(op.steps)) {
          emitters[eventType] ??= { domain: sm.domain, object: machine.object, action: op.id };
        }
      }
      for (const sub of machine.on || []) {
        if (!subscribers[sub.type]) subscribers[sub.type] = [];
        subscribers[sub.type].push({ domain: sm.domain, object: machine.object });
        for (const eventType of emittedTypes(sub.steps)) {
          (reactors[eventType] ??= []).push({ domain: sm.domain, object: machine.object, trigger: sub.type });
        }
      }
    }
    findCallbacks(doc.content?.machines);
  }

  return { emitters, reactors, subscribers, timerCallbacks };
}



const SCHEMA_SUFFIXES = ['List', 'Create', 'Update', 'Writable'];

/**
 * Resolve an annotation key or PascalCase schema name to all matching spec-relative
 * field inventory paths.
 *
 * Accepts three input formats:
 *   - PascalCase schema name: "ApplicationMemberList", "ApplicationCreate" —
 *     known suffixes (List, Create, Update, Writable) are stripped before lookup,
 *     so "ApplicationMemberList" → "ApplicationMember" → "application.members[]".
 *   - Spec-relative:   "application.members[].dateOfBirth" — first segment is a
 *     root resource prefix (camelCase schema name). Returned as-is.
 *   - Schema-relative: "applicationMember.dateOfBirth" — first segment is a
 *     sub-resource schema name (camelCase). Expanded to every spec-relative path
 *     where that schema appears as array items (e.g. all usages of ApplicationMember).
 *
 * Returns an array of spec-relative paths. Returns [key] unchanged when no
 * schema-relative expansion is found (unresolvable or already spec-relative).
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc - The OpenAPI document.
 * @param {string} key  - Annotation key, spec-relative path, or PascalCase schema name.
 * @returns {string[]}
 */
export function findSpecRelativePaths(doc, key) {
  const schemas = doc?.content?.components?.schemas ?? {};

  const dot = key.indexOf('.');
  const firstSegment = dot === -1 ? key : key.slice(0, dot);
  const restPath = dot === -1 ? '' : key.slice(dot + 1);

  // PascalCase the first segment to look up the schema, stripping known suffixes
  // so callers can pass raw schema names like "ApplicationMemberList" directly.
  let schemaName = firstSegment.charAt(0).toUpperCase() + firstSegment.slice(1);
  if (!schemas[schemaName]) {
    for (const suffix of SCHEMA_SUFFIXES) {
      if (schemaName.endsWith(suffix)) {
        const stripped = schemaName.slice(0, -suffix.length);
        if (schemas[stripped]) { schemaName = stripped; break; }
      }
    }
  }
  if (!schemas[schemaName]) return [key];

  // Search all root schemas for array properties whose items reference schemaName.
  // These represent schema-relative annotation keys — e.g. "applicationMember.dob"
  // resolves to "application.members[].dob" when ApplicationMember appears as
  // items of application.members[].
  const targetRef = `#/components/schemas/${schemaName}`;
  function itemsMatchesSchema(items) {
    if (!items) return false;
    if (items.$ref === targetRef) return true;
    for (const combinator of ['oneOf', 'anyOf', 'allOf']) {
      if (items[combinator]?.some(s => s.$ref === targetRef)) return true;
    }
    return false;
  }

  const arrayPaths = [];
  for (const [rootName, rootSchema] of Object.entries(schemas)) {
    const rootPrefix = rootName.charAt(0).toLowerCase() + rootName.slice(1);
    for (const { path, schema: pathSchema } of getPathsForObject(doc, rootSchema, rootPrefix)) {
      if (path.endsWith('[]') && itemsMatchesSchema(pathSchema.items)) {
        arrayPaths.push(path);
      }
    }
  }

  // Filter out pagination list-wrapper paths. List wrappers store their payload in
  // a property named `items` — domain arrays use meaningful names (members[], programs[]).
  // A path ending in `.items[]` is always a list wrapper, never a meaningful annotation
  // context. Removing these lets spec-relative keys like "application.id" fall through
  // unchanged instead of expanding to "applicationList.items[].id".
  const meaningfulPaths = arrayPaths.filter(p => !p.endsWith('.items[]'));

  if (meaningfulPaths.length > 0) {
    // Schema-relative key: expand to all spec-relative array usages.
    return meaningfulPaths.map(p => (restPath ? `${p}.${restPath}` : p));
  }

  // No meaningful array usages found. Derive the root path from the schema name,
  // always stripping known suffixes (ApplicationList → application, DeterminationCreate
  // → determination) so field paths match data dictionary card IDs.
  let baseName = schemaName;
  for (const suffix of SCHEMA_SUFFIXES) {
    if (baseName.endsWith(suffix)) {
      baseName = baseName.slice(0, -suffix.length);
      break;
    }
  }
  const rootPath = baseName.charAt(0).toLowerCase() + baseName.slice(1);
  return [restPath ? `${rootPath}.${restPath}` : rootPath];
}

function walkObject(doc, schema, prefix, results, visited) {
  if (!schema || typeof schema !== 'object') return;
  const resolved = resolveNode(doc, schema);
  if (!resolved || visited.has(resolved)) return;
  visited.add(resolved);

  const props = collectProps(doc, resolved);

  for (const [name, propSchema] of Object.entries(props)) {
    const propResolved = resolveNode(doc, propSchema);
    if (!propResolved) continue;

    const path = prefix ? `${prefix}.${name}` : name;

    if (propResolved.type === 'array') {
      const arrayPath = `${path}[]`;
      results.push({ path: arrayPath, schema: propResolved });
      const items = resolveNode(doc, propResolved.items);
      if (items && typeof items === 'object' && !visited.has(items)) {
        walkObject(doc, items, arrayPath, results, visited);
      }
    } else {
      results.push({ path, schema: propResolved });
      const nestedProps = collectProps(doc, propResolved);
      if (Object.keys(nestedProps).length > 0) {
        walkObject(doc, propResolved, path, results, visited);
      }
    }
  }
}
