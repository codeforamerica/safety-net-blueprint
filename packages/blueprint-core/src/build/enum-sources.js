/**
 * Resolve `x-enum-source` annotations across the contract set.
 *
 * A schema field can declare that its permitted values come from a behavioral
 * contract — the SLA types defined elsewhere, or the states of a machine —
 * instead of repeating them. This pass reads those collections and writes the
 * values in, so one edit to a state machine cannot leave a schema enumerating
 * states that no longer exist.
 *
 * It runs after overlays, so the values reflect the set's customizations.
 *
 * Three annotation forms, and one named source:
 *
 *     x-enum-source: "slaTypes[].id"
 *     x-enum-source: { source: "states[].id", machine: "Ticket" }
 *     x-enum-source: { registry: "transcription-services" }
 *     x-enum-source: domains
 *
 * The values are written as the field's `enum`, or for a registry whose
 * entries say what they are, as a `oneOf` of each value's `const` with its
 * entry's `title` and `description`, as JSON Schema describes values one by
 * one. The annotation stays beside them, so the build still says where they come from: two
 * fields drawing on the same registry draw on the same list.
 *
 * An annotation that names no values stops the build, every one listed: a
 * field meant to have a fixed list and left open would accept anything. The
 * exception is a registry declared with no entries, as a package declares one
 * for the set that uses it to fill: until the set does, the field accepts no
 * value, written as `not: {}`, since JSON Schema validators refuse an empty
 * `enum`.
 * Only the documents that hold schemas are read.
 *
 * The object form picks one machine's states; the string form takes every
 * machine's states in the document. The registry form takes the entry ids of
 * the domain's registry of that type (the platform's, for a document of no
 * domain), from every file of it, so a list several
 * files contribute to — the framework's providers and a set's own — is
 * written nowhere as a list. `domains` is the domains the set defines —
 * those its OpenAPI, AsyncAPI and rules documents declare — so the Domain enum
 * is written nowhere as a list.
 */

import { definedDomains, extractDomain } from '../contract-types.js';
import { load } from '../load.browser.js';

const ANNOTATION = 'x-enum-source';

/** The framework's domain, whose registries a document of no domain draws on. */
const PLATFORM = 'platform';

/** Keys whose values are maps of names, not of schema keywords. */
const NAMING = new Set(['properties', 'patternProperties', '$defs', 'definitions']);
const SOURCE_SYNTAX = /^(\w+)\[\]\.(\w+)$/;
/** The contract types that hold schemas, where the annotation is written. */
const HOLDS_SCHEMAS = new Set(['openapi', 'asyncapi', 'schema', 'components']);

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 * @throws {Error} When an annotation names no values, listing every one that doesn't
 */
export function injectEnumSources(docs) {
  const index = buildIndex(docs);
  const problems = [];
  const applied = [];

  const injected = docs.map((doc) => {
    if (!HOLDS_SCHEMAS.has(doc.type)) return doc;
    const where = doc.relativePath ?? doc.path;
    let count = 0;

    // States, SLA types and registries are the annotated document's own
    // domain's, when it has one; domains are the set's. A document of no
    // domain, such as the framework's shared components, draws on the
    // platform's registries, as the error's code does on its problems.
    const domain = doc.domain ?? extractDomain(doc.content);
    const content = transform(doc.content, '', {
      inDomain: (key) => index.get(domain ? `${key}@${domain}` : /^(described:)?registry:/.test(key) ? `${key}@${PLATFORM}` : key),
      inSet: (key) => index.get(key),
      onInjected: () => { count += 1; },
      onWarning: (message) => problems.push(`${message} (${where})`),
    });

    if (count === 0) return doc;

    applied.push(`Injected ${count} enum(s) from source contracts -> ${where}`);
    return load({ ...doc, content });
  });

  if (problems.length) {
    throw new Error(`${ANNOTATION} names no values:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
  return { docs: injected, warnings: [], applied };
}

/**
 * Collect the value lists that annotations can draw from.
 *
 * Keys are the collection name — `slaTypes`, `states` — plus `states:{Object}`
 * for each machine, so an annotation can name one machine's states, and
 * `domains` for the domains the set defines. `states@{domain}`,
 * `states:{Object}@{domain}` and `slaTypes@{domain}` are one domain's, pooling
 * every document of it, and `registry:{type}@{domain}` every registry file of
 * that domain's type, sorted: an annotation in a domain takes its own domain's, never
 * whichever document happened to be read last — which, once the framework
 * added a state machine of its own, gave workflow's Task the Transcript's
 * states. A machine's name is unique only within its domain.
 *
 * @param {import('../../types.js').Doc[]} docs
 * @returns {Map<string, string[]>}
 */
function buildIndex(docs) {
  const index = new Map();

  const domains = definedDomains(docs);
  if (domains.length > 0) index.set('domains', domains);

  const registries = new Map();

  for (const doc of docs) {
    const domain = doc.domain ?? extractDomain(doc.content);

    if (doc.type === 'registry' && typeof doc.content?.type === 'string') {
      const key = `registry:${doc.content.type}@${domain}`;
      const pooled = registries.get(key) ?? new Set();
      for (const id of Object.keys(doc.content.entries ?? {})) pooled.add(id);
      registries.set(key, pooled);
      // What each entry is, in words, for the values written from it.
      const described = index.get(`described:${key}`) ?? new Map();
      for (const [id, entry] of Object.entries(doc.content.entries ?? {})) {
        described.set(id, { ...(entry?.title ? { title: entry.title } : {}), ...(entry?.description ? { description: String(entry.description).trim() } : {}) });
      }
      index.set(`described:${key}`, described);
      continue;
    }

    const pool = (key, values) => {
      index.set(key, values);
      if (domain) index.set(`${key}@${domain}`, [...new Set([...(index.get(`${key}@${domain}`) ?? []), ...values])]);
    };

    if (doc.type === 'sla-types' && Array.isArray(doc.content?.slaTypes)) {
      pool('slaTypes', ids(doc.content.slaTypes));
    }

    if (doc.type !== 'state-machine' || !doc.content) continue;

    // Some state machines declare states at the top level rather than under a
    // machine; both forms feed the flat `states` key.
    if (Array.isArray(doc.content.states)) {
      pool('states', ids(doc.content.states));
      continue;
    }

    if (!Array.isArray(doc.content.machines)) continue;

    const all = [];
    for (const machine of doc.content.machines) {
      if (!Array.isArray(machine.states)) continue;
      const stateIds = ids(machine.states);
      all.push(...stateIds);
      if (machine.object) {
        index.set(`states:${machine.object}`, stateIds);
        if (domain) index.set(`states:${machine.object}@${domain}`, stateIds);
      }
    }
    pool('states', all);
  }

  for (const [key, pooled] of registries) index.set(key, [...pooled].sort());

  return index;
}

/**
 * @param {{ id?: string }[]} entries
 * @returns {string[]}
 */
function ids(entries) {
  return entries.map((entry) => entry?.id).filter(Boolean);
}

/**
 * Rebuild a tree with every annotation replaced by the values it names.
 *
 * Annotations are reached at any depth, including inside `allOf`, `oneOf` and
 * `anyOf` arrays, which is where composed schemas put them.
 *
 * @param {*} node
 * @param {string} path - Location within the document, for warnings
 * @param {{ inDomain: Function, inSet: Function, onInjected: Function, onWarning: Function }} handlers
 * @param {boolean} [naming] - Whether the node's keys are names
 * @returns {*}
 */
function transform(node, path, handlers, naming = false) {
  if (!node || typeof node !== 'object') return node;

  if (Array.isArray(node)) {
    return node.map((item, i) => transform(item, `${path}[${i}]`, handlers));
  }

  // A map of names, such as a schema's $defs, can name a definition
  // x-enum-source, as the framework's extensions.yaml does; that's a name,
  // not an annotation.
  const children = Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => naming || key !== ANNOTATION)
      .map(([key, value]) => [key, transform(value, path ? `${path}.${key}` : key, handlers, NAMING.has(key))])
  );

  const annotation = naming ? undefined : node[ANNOTATION];
  if (!annotation) return children;

  const values = resolveAnnotation(annotation, path, handlers);
  if (values === null) return { ...children, [ANNOTATION]: annotation };

  handlers.onInjected();
  // The annotation stays beside the values, so a reader of the build
  // can still tell two fields draw on the same source.
  if (values.length === 0) return { ...children, not: {}, [ANNOTATION]: annotation };
  // A registry's values, when its entries say what they are, as JSON Schema
  // describes values one by one: a const each, with its title and description.
  const words = values.described;
  if (words && values.some((value) => Object.keys(words.get(value) ?? {}).length)) {
    return { ...children, oneOf: values.map((value) => ({ const: value, ...(words.get(value) ?? {}) })), [ANNOTATION]: annotation };
  }
  return { ...children, enum: values, [ANNOTATION]: annotation };
}

/**
 * @param {string|{source: string, machine?: string}|{registry: string}} annotation
 * @param {string} path
 * @param {{ inDomain: Function, inSet: Function, onWarning: Function }} handlers
 * @returns {string[]|null} Values, or null when the annotation cannot be resolved
 */
function resolveAnnotation(annotation, path, handlers) {
  if (typeof annotation === 'object' && annotation?.registry !== undefined) {
    const type = annotation.registry;
    const values = typeof type === 'string' ? handlers.inDomain(`registry:${type}`) : null;
    if (!values) {
      handlers.onWarning(`${ANNOTATION}: no registry of type "${type}" in this document's domain at #${path}`);
      return null;
    }
    // Each with its entry's title and description, to write as a described value.
    const described = handlers.inDomain(`described:registry:${type}`);
    return Object.assign([...values], { described });
  }

  if (annotation === 'domains') {
    const values = handlers.inSet('domains');
    if (!values || values.length === 0) {
      handlers.onWarning(`${ANNOTATION}: no OpenAPI, AsyncAPI or rules document declares a domain, at #${path}`);
      return null;
    }
    return values;
  }

  const source = typeof annotation === 'string' ? annotation : annotation?.source;
  const machine = typeof annotation === 'string' ? null : annotation?.machine ?? null;

  if (typeof source !== 'string') {
    handlers.onWarning(`${ANNOTATION}: no source given at #${path}`);
    return null;
  }

  const match = source.match(SOURCE_SYNTAX);
  if (!match) {
    handlers.onWarning(`${ANNOTATION}: invalid syntax "${source}" at #${path}`);
    return null;
  }

  const [, collection] = match;
  const key = collection === 'states' && machine ? `states:${machine}` : collection;
  const values = handlers.inDomain(key);

  if (!values || values.length === 0) {
    const qualifier = machine ? ` (machine: ${machine})` : '';
    handlers.onWarning(`${ANNOTATION}: no values found for "${collection}"${qualifier} at #${path}`);
    return null;
  }

  return values;
}
