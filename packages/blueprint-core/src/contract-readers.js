/**
 * What the blueprint-authored contract types declare, read out of a set.
 *
 * These are the readers behind `extract(docs, 'state-machines')` and its three
 * siblings. Each had an implementation in `blueprint-mock-server` that did its
 * own `readdirSync` over the contracts directory, filtered by a hardcoded
 * filename suffix, parsed the YAML itself and skipped documents missing a
 * `domain` — four copies of what `discover` and `load` already do, and four
 * reasons the server could not run without a filesystem.
 *
 * They are readers rather than generators in `extract`'s sense: every field
 * returned is stated in the documents, with two exceptions. The state machine
 * reader follows `extends` and the `$ref`s in action schemas, resolving within
 * the set. And the state machine and composition readers report what each
 * attaches to — `api`, the OpenAPI document, and `resource`, the resource in
 * its model (`attachment.js`) — and the rules reader the route each ruleset is
 * evaluated at, so a consumer serves them where resolve documented them.
 *
 * Unlike the loaders these replace, a document that declares none of the
 * section being asked for is skipped silently instead of warning. `validate`
 * is what reports a malformed contract; a reader that writes to stderr makes
 * every consumer inherit that choice.
 */

import { followRef, indexByRelativePath, splitRef, pointerInto } from './ref-lookup.js';
import { governedResource, declaredResource } from './attachment.js';
import { rulesetEndpointPath } from './rules.js';
import { expandEmits } from './event-names.js';
import { extractDomain } from './contract-types.js';

/** Envelope keys a config document carries that are not catalogs. */
export const CONFIG_METADATA_KEYS = new Set(['$schema', 'version', 'domain', 'capability']);

/** @param {import('../types.js').Doc[]} docs @param {string} type */
const ofType = (docs, type) => docs.filter((d) => d.type === type && d.content?.domain);

/**
 * SLA type definitions, by domain.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ domain: string, slaTypes: object[], relativePath: string|null }[]}
 */
export function readSlaTypes(docs) {
  return ofType(docs, 'sla-types')
    .filter((doc) => doc.content.slaTypes)
    .map((doc) => ({
      domain: doc.content.domain,
      slaTypes: doc.content.slaTypes,
      relativePath: doc.relativePath,
    }));
}

/**
 * Metric definitions, by domain.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ domain: string, metrics: object[], relativePath: string|null }[]}
 */
export function readMetrics(docs) {
  return ofType(docs, 'metrics')
    .filter((doc) => doc.content.metrics)
    .map((doc) => ({
      domain: doc.content.domain,
      metrics: doc.content.metrics,
      relativePath: doc.relativePath,
    }));
}

/**
 * Domain configuration catalogs, by domain.
 *
 * A catalog is a top-level entry that declares the resource it seeds and its
 * entries — `queues: { resource: Queue, entries: [...] }`; everything else at
 * the top level is envelope metadata. Each catalog reports what it seeds:
 * `api`, the OpenAPI document of the domain declaring the resource, and
 * `resource`, that resource in its model — both null when none does, which
 * `validate` reports. `*-config-schema.yaml` is excluded for free, because
 * `discover` types it as `schema` rather than `config`.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ domain: string, version: string, catalogs: Record<string, { resourceName: string, entries: object[], api: object|null, resource: object|null }>, relativePath: string|null }[]}
 */
export function readConfigs(docs) {
  return ofType(docs, 'config').map((doc) => {
    const catalogs = {};
    for (const [key, value] of Object.entries(doc.content)) {
      if (CONFIG_METADATA_KEYS.has(key) || typeof value?.resource !== 'string' || !Array.isArray(value.entries)) continue;
      let attached = { api: null, resource: null };
      try {
        attached = governed(docs, doc.content.domain, value.resource);
      } catch {
        // Two resources with the name: reported where attachment is decided.
      }
      catalogs[key] = { resourceName: value.resource, entries: value.entries, ...attached };
    }
    return {
      domain: doc.content.domain,
      version: doc.content.version,
      catalogs,
      relativePath: doc.relativePath,
    };
  });
}

/**
 * State machines, one entry per machine.
 *
 * Two authored shapes are flattened to one result shape. The current format
 * declares `machines: [{ object, states, actions, ... }]`; the older one puts
 * a single machine's `object` and `transitions` at the top level. Either way
 * `machine` points at the machine and `stateMachine` at the document holding
 * it, so a caller never has to ask which shape it was given.
 *
 * Three things are resolved against the set while reading:
 *
 *   `extends:`        the extended document's guards and procedures are
 *                     attached as `_platformGuards` / `_platformProcedures`.
 *                     Matched on filename alone, ignoring any directory part,
 *                     so moving a file does not require editing every
 *                     document that extends it.
 *   action `$ref`s    `schema.request`, `response.schema` and the deprecated
 *                     `schema.response` are replaced by what they point at.
 *   short emits       `emit: paused` gets its full type,
 *                     `communication.transcript.paused` (event-names.js).
 *
 * @param {import('../types.js').Doc[]} docs
 * Each entry also carries what its machine governs: `api`, the OpenAPI
 * document, and `resource`, the resource in its model named for the machine's
 * object. Both null when nothing in the domain serves the object.
 *
 * @returns {{ domain: string, object: string, apiSpec: string|null, api: object|null, resource: object|null, stateMachine: object, machine: object, relativePath: string|null }[]}
 */
export function readStateMachines(docs) {
  const byRelativePath = indexByRelativePath(docs);

  // Every state machine document, including one that declares only guards and
  // procedures. Such a document is a library: it exists to be extended, has no
  // machines of its own, and declares no domain, because its identity is not
  // domain-scoped — a contract set is not obliged to have any particular
  // domain for it to sit in.
  const machineDocs = docs.filter((d) => d.type === 'state-machine' && d.content);

  // An entry needs both: machines to describe, and a domain to be filed under.
  // A library document has neither and is not an entry — but it stays in
  // `machineDocs` above so `extends` can find it. Filtering the whole set on
  // `domain` up front, which is what this did first, dropped the library
  // document before `extends` ran and lost every inherited guard.
  //
  // A document with machines and no domain is invalid — the schema's
  // `dependentRequired` says so — and is skipped here rather than returned
  // with `domain: undefined`, which anything indexing by domain would file
  // under the string "undefined". `validate` is what reports it.
  const isEntry = (d) =>
    (d.content.machines !== undefined || d.content.object !== undefined) && d.content.domain;

  // Check every document's `extends`, not only the ones that become entries. A
  // library document may itself declare one, and skipping the check there would
  // let a broken reference through on the one kind of document whose whole
  // purpose is to be referenced. Resolving it changes no output today —
  // inheritance is one level deep — but an unresolvable reference is still
  // broken, and finding out here beats finding out as a missing guard.
  for (const doc of machineDocs) {
    findExtended(doc.content, machineDocs, doc.relativePath);
  }

  const results = [];

  for (const doc of machineDocs.filter(isEntry)) {
    // Resolution mutates, so each document gets its own copy rather than
    // having inherited guards written onto the Doc every caller shares.
    const stateMachine = structuredClone(doc.content);

    attachExtended(stateMachine, machineDocs, doc.relativePath);
    resolveActionSchemas(stateMachine, byRelativePath, doc.relativePath);

    const entry = {
      domain: stateMachine.domain,
      apiSpec: stateMachine.apiSpec ?? null,
      stateMachine,
      relativePath: doc.relativePath,
    };

    if (Array.isArray(stateMachine.machines)) {
      // Short-named emits get their full types, as the build gives them, so an
      // unresolved set reads the same.
      stateMachine.machines = stateMachine.machines.map((m) => expandEmits(m, entry.domain));
      for (const machine of stateMachine.machines) {
        if (!machine.object) continue;
        results.push({ ...entry, object: machine.object, ...governed(docs, entry.domain, machine.object), machine });
      }
    } else if (stateMachine.object) {
      results.push({ ...entry, object: stateMachine.object, ...governed(docs, entry.domain, stateMachine.object), machine: stateMachine });
    }
  }

  return results;
}

/**
 * @param {import('../types.js').Doc[]} docs
 * @param {string} domain
 * @param {string} object
 * @returns {{ api: object|null, resource: object|null }}
 */
function governed(docs, domain, object) {
  return governedResource(docs, domain, object) ?? { api: null, resource: null };
}

/**
 * Compositions, by domain, with what they are about: `api`, the OpenAPI
 * document declaring the resource their compositions name, and `resource`,
 * that resource. Both null when the domain declares none of them.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ domain: string, doc: object, filePath: string, relativePath: string|null, api: object|null, resource: object|null }[]}
 */
export function readCompositions(docs) {
  return ofType(docs, 'compositions')
    .filter((doc) => doc.content.compositions)
    .map((doc) => {
      const collections = Object.values(doc.content.compositions).map((c) => c?.resource).filter(Boolean);
      const declared = declaredResource(docs, doc.content.domain, collections, doc.relativePath ?? doc.path);
      return {
        domain: doc.content.domain,
        doc: doc.content,
        filePath: doc.path,
        relativePath: doc.relativePath,
        api: declared?.api ?? null,
        resource: declared?.resource ?? null,
      };
    });
}

/**
 * Rules documents, by domain, with the route each ruleset is evaluated at:
 * `/{domain}` and the endpoint path it declares (`rulesetEndpointPath`). A
 * ruleset declaring no path, which validation refuses, has no route.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {{ domain: string, doc: object, filePath: string, relativePath: string|null, rulesets: { name: string, path: string }[] }[]}
 */
export function readRules(docs) {
  return ofType(docs, 'rules')
    .filter((doc) => doc.content.rulesets)
    .map((doc) => ({
      domain: doc.content.domain,
      doc: doc.content,
      filePath: doc.path,
      relativePath: doc.relativePath,
      rulesets: Object.entries(doc.content.rulesets)
        .map(([name, ruleset]) => ({ name, endpoint: rulesetEndpointPath(name, ruleset) }))
        .filter(({ endpoint }) => endpoint !== null)
        .map(({ name, endpoint }) => ({ name, path: `/${doc.content.domain}${endpoint}` })),
    }));
}

/**
 * The state machine document an `extends` names, resolved by its path from
 * the extending document, as a `$ref` is; null when there is no `extends` or
 * it names no state machine in the set.
 *
 * @param {object} stateMachine - A state machine document
 * @param {string|null} from - relativePath of the extending document
 * @param {import('../types.js').Doc[]} machineDocs
 * @returns {import('../types.js').Doc|null}
 */
export function extendedDocOf(stateMachine, from, machineDocs) {
  if (!stateMachine?.extends) return null;
  const found = followRef(stateMachine.extends, indexByRelativePath(machineDocs), from);
  return found ? machineDocs.find((d) => d.relativePath === found.relativePath) ?? null : null;
}

/**
 * The document an `extends` names, or null when there is no `extends`.
 *
 * Throws when the named document is not in the set. Silence here is the worst
 * available option: an engine evaluating these treats a guard it cannot find
 * as satisfied, so a document that failed to inherit its guards would pass
 * every transition those guards were supposed to gate. A contract naming a
 * file that is not there is a broken contract, not a degraded one.
 *
 * @param {object} stateMachine - A state machine document
 * @param {import('../types.js').Doc[]} machineDocs
 * @param {string|null} from - relativePath of the extending document, for the error
 * @returns {import('../types.js').Doc|null}
 * @throws {Error} When `extends` names no document in the set
 */
function findExtended(stateMachine, machineDocs, from) {
  if (!stateMachine?.extends) return null;

  const extended = extendedDocOf(stateMachine, from, machineDocs);

  if (!extended) {
    const available = machineDocs.map((d) => d.relativePath ?? '').sort().join(', ');
    throw new Error(
      `${from ?? 'a state machine'} declares extends: "${stateMachine.extends}", ` +
        `but no state machine is at that path in the contract set. ` +
        `Its guards and procedures would be missing, and a guard that cannot be ` +
        `found is treated as satisfied. Available: ${available || '(none)'}.`
    );
  }

  return extended;
}

/**
 * Attach the extended document's guards and procedures.
 *
 * @param {object} stateMachine - A copy, mutated in place
 * @param {import('../types.js').Doc[]} machineDocs
 * @param {string|null} from - relativePath of the extending document, for the error
 */
function attachExtended(stateMachine, machineDocs, from) {
  const extended = findExtended(stateMachine, machineDocs, from);
  if (!extended) return;

  stateMachine._platformGuards = extended.content.guards ?? [];
  stateMachine._platformProcedures = extended.content.procedures ?? [];
}

/**
 * Replace `$ref`s in every action's request and response schema.
 *
 * A same-document ref is resolved against the state machine itself; a
 * cross-file one against the set. An unresolvable one throws, for the same
 * reason `extends` does: the alternative is a `{ $ref: … }` object left sitting
 * where a schema should be, which validates every request body against
 * nothing at all.
 *
 * @param {object} stateMachine - A copy, mutated in place
 * @param {Map<string, *>} byRelativePath
 * @param {string|null} fromPath
 * @throws {Error} When a `$ref` names nothing in the set
 */
function resolveActionSchemas(stateMachine, byRelativePath, fromPath) {
  const target = (ref) => {
    const { file, pointer } = splitRef(ref);
    if (!file) return pointerInto(stateMachine, pointer);
    return followRef(ref, byRelativePath, fromPath)?.node;
  };

  for (const machine of stateMachine.machines ?? []) {
    for (const action of machine.actions ?? []) {
      // Each place an action names a schema: its request, what it answers
      // with, and the old place for that.
      const slots = [
        [action.schema, 'request', 'request'],
        [action.response, 'schema', 'response'],
        [action.schema, 'response', 'response'],
      ];
      for (const [holder, key, slot] of slots) {
        const ref = holder?.[key]?.$ref;
        if (typeof ref !== 'string') continue;

        const resolved = target(ref);
        if (!resolved) {
          throw new Error(
            `${fromPath ?? 'a state machine'} :: ${machine.object}.${action.id} ${slot} ` +
              `declares $ref: "${ref}", which names nothing in the contract set. ` +
              `The unresolved ref would be used as the schema, validating the ${slot} against nothing.`
          );
        }
        holder[key] = resolved;
      }
    }
  }
}

/**
 * Registry entries, keyed by registry type.
 *
 * A registry is generic on purpose: core knows the format — `type:` naming
 * what kind of registry it is, `entries:` mapping id to entry — and the
 * contract set declares which types exist. So this reads every registry in
 * the set and groups by the domain that owns it, then the type it claims,
 * rather than taking a type to look for: a registry is a domain's list, so
 * two domains can each have one of a type. A caller that wants one asks for
 * it by domain and type:
 *
 *   extract(docs, 'registries').platform.policies
 *
 * Files of one domain's type combine, which is how a system fills a list a
 * package left open.
 *
 * Lives here rather than in `blueprint-mock-server` because it reads a
 * contract type, which is `extract`'s remit. The server had its own copy that
 * took a single type and returned bare entries, so a second registry type
 * meant a second call and nothing listed what types a set actually declared.
 *
 * An entry id two files of one domain's type define refuses, naming both: the
 * second would otherwise replace the first without a word.
 *
 * @param {import('../types.js').Doc[]} docs
 * @returns {Record<string, Record<string, Record<string, object>>>} Domain,
 *   then registry type, to its merged entries, keyed by entry id
 * @throws {Error} When two files of a domain's type define the same entry id
 */
export function readRegistries(docs) {
  const byDomain = {};
  const definedIn = {};

  for (const doc of docs) {
    if (doc.type !== 'registry') continue;
    const type = doc.content?.type;
    const domain = doc.domain ?? extractDomain(doc.content);
    // Validation refuses a registry with no type or domain.
    if (typeof type !== 'string' || !type || !domain) continue;

    const entries = ((byDomain[domain] ??= {})[type] ??= {});
    const seen = (definedIn[`${domain}/${type}`] ??= {});
    const where = doc.relativePath ?? doc.path;
    for (const [id, entry] of Object.entries(doc.content.entries ?? {})) {
      // Registries are additive — several files of a type combine — so an id
      // two files define is two entries claiming one name, and the second
      // would quietly replace the first.
      if (seen[id] && seen[id] !== where) {
        throw new Error(`Registry entry "${id}" of ${domain}'s "${type}" is defined in both ${seen[id]} and ${where}. Each entry id is defined once.`);
      }
      seen[id] = where;
      entries[id] = entry;
    }
  }

  return byDomain;
}
