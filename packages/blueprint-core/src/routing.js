/**
 * Checking routing: where each domain and operation is answered
 * in one deployment (base-contracts/schemas/routing-schema.yaml). A domain's documents are
 * its API, but for those declaring one of their own within it (info.x-api),
 * which routing names with the domain; any other part of a domain is routed
 * by its operations. Routing is configuration,
 * not a contract, but it's checked like one: against its schema, and against
 * the contracts it routes, so a typo fails before anything runs rather than
 * on a call. The runtime that reads routing (the mock server, the explorer,
 * an app running the mock in its page) runs the same checks, so the messages
 * are the same everywhere (docs/conventions/patterns/routing.yaml).
 *
 * Runs in a browser as well as in Node: the schema comes from its JSON copy.
 */

import Ajv from 'ajv/dist/2020.js';
import schema from '../base-contracts/schemas/routing-schema.json' with { type: 'json' };
import { readOperations, findOperation, ambiguity } from './operations.js';

/** The domain an entry names to route every domain, as a proxy's catch-all is written. */
export const EVERY_DOMAIN = '*';

let compiled = null;
const schemaCheck = () => {
  compiled ??= new Ajv({ allErrors: true, strict: false }).compile(schema);
  return compiled;
};

/** A route, named by what a person wrote. */
export function entryName(entry, index) {
  const matching = entry?.match && typeof entry.match === 'object'
    ? ` matching ${Object.entries(entry.match).map(([path, value]) => `${path}=${value}`).join(', ')}` : '';
  if (typeof entry?.api === 'string') return `Routed API "${entry.api}"${typeof entry.domain === 'string' ? ` of ${entry.domain}` : ''}${matching}`;
  if (entry?.domain === EVERY_DOMAIN) return 'The routing entry for every domain';
  if (typeof entry?.domain === 'string') return `Routed domain "${entry.domain}"`;
  if (typeof entry?.operation === 'string') return `Routed operation "${entry.operation}"${matching}`;
  if (Array.isArray(entry?.operation)) return `Routed operations "${entry.operation.join(', ')}"${matching}`;
  return `Routing entry #${index + 1}`;
}

/** What the schema says is wrong, one sentence each, naming the entry. */
function schemaProblems(document) {
  const validate = schemaCheck();
  if (validate(document)) return [];
  const entries = Array.isArray(document?.routing) ? document.routing : [];
  const problems = validate.errors
    // A failed oneOf or anyOf reports each branch's own failure too; those
    // say what one alternative wanted, not what's wrong.
    .filter((error) => !/\/(oneOf|anyOf)\/\d/.test(error.schemaPath))
    .map((error) => {
      const [, index, rest = ''] = error.instancePath.match(/^\/routing\/(\d+)(.*)$/) ?? [];
      const subject = index === undefined
        ? (error.instancePath === '' ? 'The routing configuration' : 'routing')
        : entryName(entries[Number(index)], Number(index));
      const field = rest.split('/').slice(1).join('.');
      const under = field ? `${field}.` : '';
      if (/\/properties\/handler\//.test(error.schemaPath)) return `${subject}'s handler, in a file, is a JavaScript module: a path ending .js or .mjs`;
      if (error.schemaPath.includes('/then/') || error.keyword === 'if') return `${subject} has a match, so it routes operations, not a domain`;
      // An API without its domain says so on its own (dependentRequired).
      if (error.keyword === 'oneOf' && !field && entries[Number(index)]?.api !== undefined && entries[Number(index)]?.domain === undefined) return null;
      if (error.keyword === 'oneOf' && !field) return `${subject} needs exactly one of "domain" or "operation"`;
      if (error.keyword === 'dependentRequired') return `${subject} names an API without its domain: an API is declared within a domain, and named with it`;
      if (error.keyword === 'anyOf' && !field) return `${subject} needs exactly one of "to" or "handler"`;
      if (error.keyword === 'additionalProperties') return `${subject} has an unknown key "${under}${error.params.additionalProperty}"`;
      if (error.keyword === 'required') return `${subject} needs "${under}${error.params.missingProperty}"`;
      return field ? `${subject} "${field}" ${error.message}` : `${subject} ${error.message}`;
    })
    .filter(Boolean);
  return [...new Set(problems)];
}

/**
 * What the contracts declare that routing names: operations, each with its
 * domain, each operation's request fields, and which operations something
 * outside the contracts answers.
 *
 * @param {import('../types.js').Doc[]} docs
 */
export function routingFacts(docs) {
  const operations = readOperations(docs);
  const { requestFields, external } = operationFacts(docs);
  return { operations, requestFields, external };
}

/** The key an operation's facts are kept under: its document and id. */
const factKey = (file, id) => `${file}#${id}`;

/**
 * Per operation, keyed by its document and id (factKey): its request body's top-level fields,
 * each with the values it allows when it lists them (enum), and whether
 * something outside the contracts answers it (x-relationship external, on it
 * or at its document's root).
 *
 * @returns {{ requestFields: Map<string, Map<string, unknown[]|null>>, external: Set<string> }}
 */
function operationFacts(docs) {
  const requestFields = new Map();
  const external = new Set();
  for (const doc of docs) {
    if (doc.type !== 'openapi') continue;
    const wholeApi = doc.content?.['x-relationship']?.type === 'external';
    for (const item of Object.values(doc.content?.paths ?? {})) {
      for (const operation of Object.values(item ?? {})) {
        if (!operation?.operationId) continue;
        const key = factKey(doc.relativePath, operation.operationId);
        if (wholeApi || operation['x-relationship']?.type === 'external') external.add(key);
        const json = operation.requestBody?.content?.['application/json']?.schema;
        const fields = new Map();
        collectFields(json, doc.content, fields);
        if (fields.size) requestFields.set(key, fields);
      }
    }
  }
  return { requestFields, external };
}

/** A request schema's top-level fields, through same-document refs and allOf, oneOf, anyOf. */
function collectFields(schema, root, fields, seen = new Set()) {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) return;
  seen.add(schema);
  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/')) {
    collectFields(schema.$ref.slice(2).split('/').reduce((at, key) => at?.[key], root), root, fields, seen);
    return;
  }
  for (const [field, property] of Object.entries(schema.properties ?? {})) {
    if (!fields.has(field)) fields.set(field, Array.isArray(property?.enum) ? property.enum : null);
  }
  for (const part of [...(schema.allOf ?? []), ...(schema.oneOf ?? []), ...(schema.anyOf ?? [])]) collectFields(part, root, fields, seen);
}

/**
 * Check routing against its schema and against the contract set. Every
 * problem is listed, not only the first: an entry naming nothing is the
 * failure this repository keeps finding — a declaration nobody reads, which
 * looks configured and does nothing.
 *
 * Warnings are what routing allows and the routing pattern advises against:
 * operations routed apart from the rest of their domain, which splits the
 * domain's data between two places.
 *
 * @param {unknown} document - A routing file's content: `{ routing: [...] }`
 * @param {import('../types.js').Doc[] | ReturnType<typeof routingFacts>} contracts - The contract set, or its facts
 * @returns {{ errors: string[], warnings: string[], entries: Array<{ entry: object, name: string, operations: object[], except: object[] }>,
 *   covering: (thing: { domain: string, api: string|null, id: string }) => object|null, answered: Record<string, object> }}
 *   The rest is for a runtime applying the routing: `entries`, whose
 *   `operations` holds the operations an operation entry names, empty for a
 *   domain entry; `covering`, which entry answers a thing (coveringOf); and
 *   `answered`, the operations it answers (answeredOperations)
 */
export function validateRouting(document, contracts) {
  const errors = schemaProblems(document);
  const warnings = [];
  if (errors.length) return { errors, warnings, entries: [], covering: () => null, answered: {} };
  const { operations, requestFields = new Map(), external = new Set() } = Array.isArray(contracts) ? routingFacts(contracts) : contracts;
  const domains = new Set((operations?.all ?? []).map((operation) => operation.domain).filter(Boolean));
  const routing = document.routing;
  const listed = [...domains].sort().join(', ');
  // The APIs declared within each domain (info.x-api).
  const declared = new Map();
  for (const operation of operations?.all ?? []) {
    if (!operation.domain || !operation.api) continue;
    if (!declared.has(operation.domain)) declared.set(operation.domain, new Set());
    declared.get(operation.domain).add(operation.api);
  }
  const apiNamed = (domain, api) => `${api} of ${domain}`;
  const declaredIn = (domain) => [...(declared.get(domain) ?? [])].sort().join(', ') || 'none';
  const inApi = (operation, domain, api) => operation.domain === domain && operation.api === api;
  // An API names must be declared within its domain.
  const checkApi = (domain, api, subject) => {
    if (domain === EVERY_DOMAIN) {
      errors.push(`${subject} names API "${api}" of every domain; an API is declared within one domain.`);
    } else if (!domains.has(domain)) {
      errors.push(`${subject}: domain "${domain}" declares no APIs. Domains the contracts declare: ${listed}`);
    } else if (!declared.get(domain)?.has(api)) {
      errors.push(`${subject}: ${domain} declares no API "${api}". APIs declared within it: ${declaredIn(domain)}`);
    }
  };

  const find = (ref, name) => {
    const { operation, candidates } = findOperation(operations, ref);
    if (operation) return operation;
    errors.push(candidates.length > 1
      ? `${name} is ambiguous: ${ambiguity(ref, candidates)}`
      : `${name} names no operation the contracts declare${ref === name ? '' : `: "${ref}"`}`);
    return null;
  };

  const seen = new Set();
  const entries = routing.map((entry, index) => {
    const name = entryName(entry, index);
    const ids = entry.operation === undefined ? [] : [entry.operation].flat();
    const id = `${entry.api ? `api ${apiNamed(entry.domain, entry.api)}` : entry.domain ? `domain ${entry.domain}` : `operation ${[...ids].sort().join(',')}`}${entry.match ? ` match ${JSON.stringify(entry.match)}` : ''}`;
    if (seen.has(id)) errors.push(`${name} is configured more than once`);
    seen.add(id);
    const answers = ['to', 'handler'].filter((key) => entry[key] !== undefined);
    if (answers.length !== 1) errors.push(`${name} needs exactly one of "to" or "handler"`);
    if (entry.handler !== undefined && !['function', 'string', 'object'].includes(typeof entry.handler)) {
      errors.push(`${name}'s handler is a module's path in a file; in code, a function, (request) => response, or a module`);
    }

    if (entry.api) {
      checkApi(entry.domain, entry.api, name);
    } else if (entry.domain && entry.domain !== EVERY_DOMAIN && !domains.has(entry.domain)) {
      errors.push(`${name} declares no APIs. Domains the contracts declare: ${listed}`);
    }
    const named = ids.map((ref) => find(ref, ids.length > 1 ? `${name}'s "${ref}"` : name)).filter(Boolean);
    for (const operation of named) {
      if (operation.kind === 'asyncapi' && operation.action !== 'receive') {
        errors.push(`${name}: "${operation.id}" is a send operation; an API sends its own events. Route the receive operation that hears it instead.`);
      }
    }
    if (ids.length && entry.except) errors.push(`${name} is operations, so it takes no except`);

    if (entry.match) {
      // Each field a match names is in the body of a request the entry
      // covers, and its value is one that field allows.
      const covered = named.filter((o) => o.kind === 'openapi');
      for (const [path, value] of Object.entries(entry.match)) {
        const field = path.split('.')[0];
        const declaring = covered.map((o) => requestFields.get(factKey(o.file, o.id))).filter((fields) => fields?.has(field));
        if (covered.length && !declaring.length) {
          errors.push(`${name} matches "${path}", which no request it routes has`);
          continue;
        }
        const allowed = path === field ? [...new Set(declaring.flatMap((fields) => fields.get(field) ?? []))] : [];
        if (allowed.length && !allowed.includes(value)) {
          errors.push(`${name} matches ${path} "${value}", which ${field} doesn't allow. It allows: ${allowed.join(', ')}`);
        }
      }
    }

    const except = (entry.except ?? []).map((item) => {
      if (item.api) {
        checkApi(item.domain, item.api, `${name}'s except`);
        if (entry.api || (entry.domain !== EVERY_DOMAIN && item.domain !== entry.domain)) {
          errors.push(`${name} excepts API "${apiNamed(item.domain, item.api)}", which isn't inside it. An except names an API on * or on its domain's entry.`);
        }
        return { domain: item.domain, api: item.api };
      }
      if (item.domain) {
        if (entry.domain !== EVERY_DOMAIN) {
          errors.push(`${name} excepts domain "${item.domain}", which isn't inside it. An except names a domain only on *.`);
        } else if (!domains.has(item.domain)) {
          errors.push(`${name} excepts domain "${item.domain}", which declares no APIs. Domains the contracts declare: ${listed}`);
        }
        return { domain: item.domain };
      }
      const excepted = find(item.operation, `${name}'s except`);
      const inside = !excepted || entry.domain === EVERY_DOMAIN
        || (entry.api ? inApi(excepted, entry.domain, entry.api) : excepted.domain === entry.domain);
      if (!inside) errors.push(`${name} excepts "${item.operation}", which isn't inside it.`);
      return { operation: excepted };
    }).filter((item) => item.domain || item.operation);
    return { entry, name, operations: named, except };
  });

  // Operations routed on their own, when no match chooses them per request
  // and something other than the contracts doesn't answer them anyway, split
  // their domain's data: what one place creates, the other doesn't have.
  for (const { entry, name, operations: named } of entries) {
    if (entry.match) continue;
    const apart = named.filter((o) => o.kind === 'openapi' && !external.has(factKey(o.file, o.id)));
    // By the API each is in: its domain's own, or one declared within it.
    const apis = new Map(apart.map((o) => [`${o.domain}\u0000${o.api ?? ''}`, o]));
    for (const { domain, api } of apis.values()) {
      const apiRouted = entries.some(({ entry: other }) => other !== entry && (other.domain === EVERY_DOMAIN
        // A domain's entry covers the APIs declared within it too.
        || (other.api ? other.domain === domain && other.api === api : other.domain === domain)));
      if (!apiRouted) {
        const whole = api ? `API ${apiNamed(domain, api)}` : domain;
        warnings.push(`${name} is routed apart from the rest of ${whole}. If it reads or writes its records, the two places will disagree about what exists; route ${api ? 'the API' : 'the domain'} instead. Routing operations fits when something outside the contracts answers them, or they keep no data of their own.`);
      }
    }
  }
  const covering = coveringOf(entries);
  return { errors, warnings, entries, covering, answered: answeredOperations(covering, operations, external) };
}

/** How narrow an entry is: operations over an API, an API over its domain, a domain over every one. */
const narrowness = (entry) => (entry.operation ? 2 : entry.api ? 1 : entry.domain === EVERY_DOMAIN ? -1 : 0);

/**
 * Who answers a thing, from checked entries: the narrowest entry that covers
 * it, unless its except takes it back; or, when entries of that narrowness
 * have a match, all of them, chosen between per request (`{ matching }`).
 * Null when no entry covers it. An operation id is unique in the set.
 */
function coveringOf(entries) {
  return ({ domain, api, id }) => {
    const covers = entries.filter(({ entry, operations: named }) => (named.length
      ? named.some((operation) => operation.id === id)
      : entry.api ? entry.domain === domain && entry.api === api : entry.domain === EVERY_DOMAIN || entry.domain === domain));
    const chosen = covers.sort((a, b) => narrowness(b.entry) - narrowness(a.entry))[0];
    if (!chosen) return null;
    const excepted = chosen.except.some((e) => (e.api ? e.domain === domain && e.api === api
      : e.domain ? e.domain === domain : e.operation.id === id));
    if (excepted) return null;
    if (!chosen.entry.match) return chosen;
    const matching = covers.filter((c) => c.entry.match && narrowness(c.entry) === narrowness(chosen.entry));
    return { ...chosen, entry: { matching: matching.map((c) => c.entry) } };
  };
}

/**
 * The API operations this routing answers, by operationId, as the platform's
 * environment endpoint gives them (platform-environment-openapi.yaml): one the
 * contracts answer, which no entry covers, or one an entry covers, unless
 * it's answered outside the contracts and no entry covers it. Its entry is
 * empty, or, when entries chosen by a match cover it, the request body they
 * take, in OpenAPI's Request Body Object form: one field's values as its
 * `enum`, or one schema per entry under `anyOf` when they match on
 * different fields. A request no entry matches is refused.
 */
function answeredOperations(covering, operations, external) {
  const answered = {};
  for (const operation of operations?.all ?? []) {
    if (operation.kind !== 'openapi') continue;
    const chosen = covering({ domain: operation.domain, api: operation.api ?? null, id: operation.id });
    if (!chosen) {
      if (!external.has(factKey(operation.file, operation.id))) answered[operation.id] = {};
      continue;
    }
    const matching = chosen.entry.matching;
    answered[operation.id] = matching ? { requestBody: { content: { 'application/json': { schema: matchedSchema(matching) } } } } : {};
  }
  return answered;
}

/** The request body entries' matches take: a value at each dotted path. */
function matchedSchema(matching) {
  const at = (path, value) => path.split('.').reduceRight((inner, field) => ({ properties: { [field]: inner }, required: [field] }), value);
  const paths = [...new Set(matching.flatMap((entry) => Object.keys(entry.match)))];
  if (paths.length === 1 && matching.every((entry) => Object.keys(entry.match).length === 1)) {
    return at(paths[0], { enum: [...new Set(matching.map((entry) => entry.match[paths[0]]))] });
  }
  return { anyOf: matching.map((entry) => ({ allOf: Object.entries(entry.match).map(([path, value]) => at(path, { enum: [value] })) })) };
}
