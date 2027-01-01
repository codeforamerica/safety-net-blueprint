/**
 * A `Doc` — what a contract document is, once it has been parsed.
 *
 * `load` reads a file and produces one of these. The building is separate from
 * the reading because a browser has the second half of the problem without the
 * first: `extract(artifact, 'docs')` is handed documents that were parsed in
 * Node and serialized, and has to rebuild the same objects without touching a
 * filesystem (#448).
 *
 * A Doc is plain data: its fields, its content, every `$ref` in it (`refs`)
 * and its normalized view (`model`), worked out here from its content. There
 * are no methods, so a Doc is the same thing as JSON, in a page, in Node, and
 * to a validator or generator written in any language, which reads Docs as
 * JSON on stdin. Core reads the same fields, so a gap in them shows up in core
 * first. Following a `$ref` into another document needs the whole set, so it
 * isn't a Doc's: `extract(docs, 'references')` does it.
 *
 * Because `refs` and `model` are worked out from the content, a Doc whose
 * content changes is made again, with `load({ ...doc, content })`, never
 * copied with new content, which would keep the old `refs` and `model`. A Doc
 * is frozen, so assigning one of its fields throws.
 *
 * Deliberately free of Node imports, like `ref-lookup.js`, and for the same
 * reason: an `fs` import here would put the filesystem back into `extract`'s
 * module graph, which the browser entry's guard test exists to catch.
 */

import { buildApiModel } from './openapi/model.js';
import { schemaValues } from './schema-values.js';

/** The types besides OpenAPI that hold schemas, whose model is what it says about them. */
const SCHEMA_TYPES = new Set(['asyncapi', 'schema', 'components']);
import { extractDomain, extractApi, protocolsOf, isAdapter } from './contract-types.js';

/**
 * Build a Doc from already-parsed document data.
 *
 * `path` falls back to `relativePath` because an artifact has no filesystem to
 * be absolute against — it stores only each document's position in the set, so
 * that is the only path it can offer. Readers that want a filename take the
 * last segment and are unaffected; the one place deriving a set root by
 * stripping `relativePath` off `path` is `validate`, which runs over documents
 * from `discover` before any artifact is written.
 *
 * @param {object} fields
 * @param {string} [fields.path] - Where the document came from, when it came from somewhere
 * @param {string|null} [fields.relativePath] - Its path within the contract set
 * @param {string|null} [fields.url] - The URL its package gives it; null outside a package
 * @param {string|null} [fields.package] - The npm name of the package it comes from
 * @param {{ url: string, path: string }|null} [fields.repository] - Where it is in its package's repository
 * @param {string|null} [fields.domain] - Falls back to what the content declares
 * @param {string} fields.type - From `detectType`
 * @param {*} fields.content - The parsed document
 * @returns {import('../types.js').Doc}
 */
export function toDoc({ path, relativePath = null, url = null, package: packageName = null, repository = null, domain = null, type, content }) {
  // Frozen, so assigning a field, such as `doc.content`, throws rather than
  // leaving `refs` and `model` describing the old content. What's inside the
  // content isn't frozen.
  return Object.freeze({
    path: path ?? relativePath,
    relativePath,
    url,
    // The npm name of the package the file comes from, its identity, as an
    // import names it; null for a file that belongs to none.
    package: packageName,
    // Where the file is in its package's repository, from its package.json;
    // null for a file in no repository, such as one a generator added.
    repository,
    // A domain is only ever declared: info.x-domain, or domain on anything
    // that is not OpenAPI, AsyncAPI or Arazzo.
    domain: domain ?? extractDomain(content),
    // The API within its domain, when it declares one; see extractApi.
    api: type === 'openapi' || type === 'asyncapi' ? extractApi(content) : null,
    // What the API is reached over; none for an events document. See protocolsOf.
    protocols: protocolsOf(type, content),
    // An API answered outside the contracts, such as the deployment's own service; see isAdapter.
    adapter: isAdapter(type, content),
    type,
    content,
    // Every $ref in it, in the order they're written; see indexRefs.
    refs: indexRefs(content),
    // Its normalized view, or null for a type that has none; see buildModel.
    model: modelOf(type, content),
  });
}

/**
 * A document's normalized view, or null when its content is too malformed to
 * read, such as a step that isn't an object: a Doc is made for every file,
 * and validation reports what's wrong with it against its schema.
 *
 * @param {string} type
 * @param {*} content
 * @returns {*|null}
 */
function modelOf(type, content) {
  try {
    return buildModel(type, content);
  } catch {
    return null;
  }
}

/**
 * Index every $ref in a document.
 *
 * Local refs resolve to the object they point at. External refs are recorded
 * with their file and fragment but left unresolved — resolving them needs the
 * sibling documents, which extract(docs, 'references') does. A ref written
 * more than once is listed once.
 *
 * @param {*} content - Parsed document
 * @returns {import('../types.js').RefEntry[]}
 */
function indexRefs(content) {
  const refs = new Map();

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        const hashIdx = value.indexOf('#');
        const file = hashIdx === 0 ? null : value.slice(0, hashIdx === -1 ? value.length : hashIdx);
        const pointer = hashIdx === -1 ? '' : value.slice(hashIdx + 1);
        const external = file !== null;
        // `resolved` is tracked separately from `target` because a pointer can
        // legitimately address a null node. Collapsing the two would report a
        // valid reference as broken.
        const found = external ? undefined : resolvePointer(content, pointer);
        // A pointer that passes through a reference to another document — an
        // operation's message under a channel listed by reference — lands
        // there, so it's that document's to check, as an external ref is.
        const viaFile = !external && found === undefined ? fileOnTheWay(content, pointer) : null;
        refs.set(value, {
          ref: value,
          pointer,
          external,
          file,
          // The last fragment segment, which is the schema name across every
          // ref form: #/components/schemas/Foo, #/$defs/Foo, and external
          // refs ending in either.
          name: pointer.split('/').filter(Boolean).pop() ?? null,
          resolved: external || viaFile ? null : found !== undefined,
          target: found ?? null,
        });
      }
      walk(value);
    }
  }

  walk(content);
  return [...refs.values()];
}

/**
 * Follow a JSON Pointer within a document.
 *
 * @param {*} root - Document to walk
 * @param {string} pointer - Fragment, e.g. '/components/schemas/Application'
 * @returns {*} The referenced value, or undefined if the path does not exist
 */
export function resolvePointer(root, pointer) {
  if (!pointer) return root;

  let node = root;
  for (const rawSegment of pointer.split('/').filter(Boolean)) {
    const segment = rawSegment.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object') return undefined;
    node = node[segment];
  }
  return node;
}

/**
 * The file a pointer reaches through a `$ref` on the way to its target, if it
 * does: `/channels/a.b/messages/X` where `/channels/a.b` is `{$ref:
 * '../a/a-events-asyncapi.yaml#/channels/a.b'}`. Dereferencing tools follow
 * it; this only says where to.
 *
 * @param {*} root
 * @param {string} pointer
 * @returns {string|null}
 */
function fileOnTheWay(root, pointer) {
  let node = root;
  for (const rawSegment of pointer.split('/').filter(Boolean)) {
    if (node === null || typeof node !== 'object') return null;
    if (typeof node.$ref === 'string' && !node.$ref.startsWith('#')) return node.$ref.split('#')[0];
    node = node[rawSegment.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return null;
}

/**
 * Build the normalized view for blueprint-authored contract types.
 *
 * State machines are normalized so every step has one shape; an OpenAPI
 * document is read as the resources it serves (`openapi/model.js`). Every
 * document that holds schemas lists those with a fixed set of values, by
 * where each is (`schema-values.js`). Rules and
 * compositions get a model when something needs to walk them — adding one is
 * additive, since every Doc already carries the field.
 *
 * @param {string} type - Contract type from detectType
 * @param {*} content - Parsed document
 * @returns {*|null} Normalized view, or null for standards-defined types
 */
function buildModel(type, content) {
  if (type === 'openapi') return content && typeof content === 'object' ? { ...buildApiModel(content), schemas: schemaValues(content) } : null;
  // A document of schemas only, its own or an API's events: what it says about them.
  if (SCHEMA_TYPES.has(type)) return content && typeof content === 'object' ? { schemas: schemaValues(content) } : null;
  if (type !== 'state-machine') return null;
  if (!content || typeof content !== 'object') return null;

  // A base state machine (one others `extend`) carries shared procedures at the
  // top level and declares no machines of its own. Both shapes are normalized,
  // so `model` is non-null for every blueprint-authored document.
  return {
    machines: (content.machines ?? []).map((machine) => ({
      ...machine,
      actions: normalizeStepHolders(machine.actions),
      on: normalizeStepHolders(machine.on),
      procedures: normalizeStepHolders(machine.procedures),
    })),
    procedures: normalizeStepHolders(content.procedures),
  };
}

/**
 * Normalize the steps of every entry in an action, event, or procedure list.
 *
 * All three carry a `steps` array; only their surrounding fields differ, so
 * those are passed through untouched.
 *
 * @param {object[]} holders - Entries from machine.actions/events/procedures
 * @returns {object[]}
 */
function normalizeStepHolders(holders) {
  if (!Array.isArray(holders)) return [];
  return holders.map((holder) => ({ ...holder, steps: normalizeSteps(holder.steps) }));
}

/**
 * Convert the step list of an action into uniform nodes.
 *
 * The authored format nests bodies under a different key per step kind —
 * `then`/`else` on if, `when` on match, `do` on forEach — and puts
 * `description` inside the body for set/emit but beside it for the branching
 * kinds. Normalizing gives every step `{ kind, ...fields, children }`, so a
 * caller walks the tree with plain recursion instead of a helper per kind.
 *
 * It also collapses the one dual shape in the authored format: `call` is
 * either a procedure name or an HTTP request object. The model always reports
 * both `procedure` and `request`, one of them null.
 *
 * @param {object[]} steps - Authored steps from content
 * @returns {{ kind: string, children: object[] }[]}
 */
function normalizeSteps(steps) {
  if (!Array.isArray(steps)) return [];
  return steps.map(normalizeStep);
}

/**
 * @param {object} step - One authored step
 * @returns {{ kind: string, children: object[] }}
 */
function normalizeStep(step) {
  if ('if' in step) {
    return {
      kind: 'if',
      condition: step.if,
      description: step.description,
      children: [
        { kind: 'then', children: normalizeSteps(step.then) },
        ...(step.else ? [{ kind: 'else', children: normalizeSteps(step.else) }] : []),
      ],
    };
  }

  if ('match' in step) {
    return {
      kind: 'match',
      on: step.match,
      description: step.description,
      children: Object.entries(step.when ?? {}).map(([value, branchSteps]) => ({
        kind: 'case',
        value,
        children: normalizeSteps(branchSteps),
      })),
    };
  }

  if ('forEach' in step) {
    return {
      kind: 'forEach',
      ...step.forEach,
      description: step.description,
      children: normalizeSteps(step.do),
    };
  }

  if ('call' in step) {
    // A string names a procedure, unless it starts with $: then it holds a
    // call to an operation, as `$request.call` does.
    const isProcedure = typeof step.call === 'string' && !step.call.startsWith('$');
    return {
      kind: 'call',
      procedure: isProcedure ? step.call : null,
      request: isProcedure ? null : step.call,
      ...(step.runAs ? { runAs: step.runAs } : {}),
      description: step.description,
      children: step.catch
        ? [{ kind: 'catch', ...(step.catch.to ? { to: step.catch.to } : {}), children: normalizeSteps(step.catch.do) }]
        : [],
    };
  }

  // set and emit carry their own description inside the body, so spread last.
  const kind = Object.keys(step)[0] ?? 'unknown';
  const body = step[kind];
  // `emit: paused` names an event of the machine by id.
  if (kind === 'emit' && typeof body === 'string') return { kind, event: body, children: [] };
  return {
    kind,
    ...(body && typeof body === 'object' && !Array.isArray(body) ? body : {}),
    children: [],
  };
}
