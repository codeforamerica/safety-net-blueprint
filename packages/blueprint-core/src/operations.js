/**
 * Every operation a contract set has, and finding one by what names it.
 *
 * A state machine's call, a Suggestion's proposed call, an Arazzo step and a
 * routing entry each name an operation by id. OpenAPI and AsyncAPI make an id
 * unique only within its document; a contract set makes it unique in the set
 * (duplicate-operation-id), so an id alone names one operation. The ids the
 * build generates are too: a domain's operation receiving an event is named for
 * the domain as well as the event (`workflowReceivesIntakeApplicationSubmitted`).
 *
 * A reference is one of:
 *
 *   claimTask                                  the operation's id
 *   $sourceDescriptions.workflow.claimTask     an Arazzo step's, by its source
 *
 * The operations the build generates — state machine actions, composition and
 * rules endpoints, and the events documents — are included whether or not the
 * set has been resolved yet, generated here the way the build generates them.
 */

import { generatedOverlays, rulesApis, eventsAsyncapis } from './generate.js';
import { extractDomain, extractApi } from './contract-types.js';

const METHODS = ['get', 'put', 'post', 'patch', 'delete'];
const QUALIFIED = /^\$sourceDescriptions\.([^.]+)\.(.+)$/;


/**
 * @typedef {object} Operation
 * @property {string} id - The operationId, or the AsyncAPI operation's key
 * @property {string|null} domain - The domain it's in: its own API, or one declared within it
 * @property {string|null} api - The API within the domain, as its document's info.x-api declares; null for the domain's own
 * @property {string} file - The relative path of the document that declares it
 * @property {'openapi'|'asyncapi'} kind
 * @property {string} [method] - An OpenAPI operation's, upper case
 * @property {string} [path] - An OpenAPI operation's path, as the document writes it
 * @property {'send'|'receive'} [action] - An AsyncAPI operation's
 * @property {string|null} [event] - The event type an AsyncAPI operation sends or receives
 */

/**
 * @param {import('../types.js').Doc[]} docs - A contract set, resolved or not
 * @returns {{
 *   all: Operation[],
 *   repeated: Operation[],
 *   byId: Object<string, Operation[]>,
 * } | null} Null when the set can't be generated, so nothing can be said about it.
 *   Plain data, as everything extract reads out is: `byId` gives, for each id,
 *   every operation that has it, which is what findOperation chooses from.
 */
export function readOperations(docs) {
  const positioned = docs.filter((d) => d.relativePath !== null);
  let overlays; let generatedDocs;
  try {
    overlays = generatedOverlays(positioned);
    generatedDocs = [...rulesApis(positioned), ...eventsAsyncapis(positioned)];
  } catch {
    return null; // The set does not generate; that is reported where it fails.
  }
  // A resolved set already has what the build generates; a document it wrote
  // is read once.
  const have = new Set(positioned.map((d) => d.relativePath));
  const sources = [...positioned, ...generatedDocs.filter((d) => !have.has(d.relativePath))];
  const domainOfFile = new Map(sources.map((d) => [d.relativePath, d.domain ?? extractDomain(d.content)]));
  const apiOfFile = new Map(sources.map((d) => [d.relativePath, extractApi(d.content)]));
  const domainOf = (file) => domainOfFile.get(file) ?? null;
  const apiOf = (file) => apiOfFile.get(file) ?? null;
  const all = [];
  const repeated = [];
  const inFile = new Map();
  const add = (operation) => {
    const key = `${operation.file}#${operation.id}`;
    const earlier = inFile.get(key);
    if (earlier) {
      // The same path generated onto a set that already has it is the same operation.
      if (earlier.method !== operation.method || earlier.path !== operation.path) repeated.push(operation);
      return;
    }
    inFile.set(key, operation);
    all.push(operation);
  };

  const fromPaths = (paths, file) => {
    for (const [path, item] of Object.entries(paths ?? {})) {
      for (const method of METHODS) {
        const id = item?.[method]?.operationId;
        if (id) add({ id, domain: domainOf(file), api: apiOf(file), file, kind: 'openapi', method: method.toUpperCase(), path });
      }
    }
  };

  for (const doc of sources) {
    if (doc.type === 'openapi') fromPaths(doc.content?.paths, doc.relativePath);
    if (doc.type === 'asyncapi') {
      for (const [id, operation] of Object.entries(doc.content?.operations ?? {})) {
        // The event it sends or receives: its channel's address, or its key
        // when the channel is a reference to another document's.
        const key = /^#\/channels\/([^/]+)$/.exec(operation?.channel?.$ref ?? '')?.[1];
        const channel = key ? doc.content?.channels?.[key] : null;
        const event = channel?.address ?? key ?? null;
        add({ id, domain: domainOf(doc.relativePath), api: apiOf(doc.relativePath), file: doc.relativePath, kind: 'asyncapi', action: operation?.action, event });
      }
    }
  }
  for (const overlay of overlays) {
    if (!overlay.extends) continue;
    for (const action of overlay.actions ?? []) {
      if (action.target === '$.paths') fromPaths(action.update, overlay.extends);
    }
  }

  const byId = {};
  for (const operation of all) (byId[operation.id] ??= []).push(operation);
  return { all, repeated, byId };
}

/**
 * The operation a reference names, from what readOperations reads out: the
 * operations with its id (`byId`), the Arazzo prefix `$sourceDescriptions.
 * <name>.` taken off first, and, given `options.file`, only those in that
 * document or another part of its domain's API. `candidates` holds every
 * operation it could mean: one when it's found, none when nothing has it, and
 * more than one when two documents declare the id, which validation reports
 * (duplicate-operation-id). A program in another language does the same with
 * the data.
 *
 * `$sourceDescriptions.<name>` can't be looked up here, since only the Arazzo
 * document knows which file its source is: pass that file as `options.file`.
 *
 * @param {ReturnType<typeof readOperations>} operations
 * @param {string} ref
 * @param {{ file?: string }} [options]
 * @returns {{ operation?: Operation, candidates: Operation[] }}
 */
export function findOperation(operations, ref, { file } = {}) {
  const qualified = QUALIFIED.exec(ref ?? '');
  const id = qualified ? qualified[2] : ref;
  let candidates = operations?.byId[id] ?? [];
  if (file) {
    // The document named, or another part of its domain's API.
    const domain = operations.all.find((operation) => operation.file === file)?.domain ?? null;
    candidates = candidates.filter((operation) => operation.file === file || (domain && operation.domain === domain));
  }
  return { operation: candidates.length === 1 ? candidates[0] : undefined, candidates };
}

/**
 * Why a reference names more than one operation, and what to do: give each
 * its own id (duplicate-operation-id).
 *
 * @param {string} ref
 * @param {Operation[]} candidates - More than one
 * @returns {string}
 */
export function ambiguity(ref, candidates) {
  return `"${ref}" names more than one operation (${[...new Set(candidates.map((o) => o.file))].join(', ')}); give each its own operationId`;
}
