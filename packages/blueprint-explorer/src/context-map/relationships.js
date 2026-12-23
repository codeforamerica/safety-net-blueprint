/**
 * The relationships between a contract set's contexts, in Domain-Driven
 * Design's terms, as Context Mapper names them, worked out from the contracts
 * rather than declared:
 *
 * - A context that calls another's API, listens to its events, or refers to
 *   its records, schemas or registries uses that contract as it's published:
 *   it's conformist, downstream of the other. A file is another context's
 *   when it names that context, as a registry does with `domain`, or when
 *   it's in the package of that context's API.
 *   None translates another's contract through an adapter of its own, an
 *   anticorruption layer: the contracts' adapters stand between a context and
 *   something outside them.
 * - Two contexts that use definitions no context owns, such as schemas in a
 *   package with no API of its own that name no context, share a kernel. A
 *   registry always names a context, so citing one is depending on that
 *   context, not sharing a kernel. The framework has APIs of its own, the
 *   platform's, so it's no kernel between contexts, which all use it.
 */

import { posix } from 'node:path';

/** A domain as the context map names it: `decision-support` → `decision_support`. */
const snake = (domain) => String(domain).replace(/-/g, '_');

/** The document a document's external $ref names, by its path in the build. */
function refTarget(doc, ref, byPath) {
  return ref.external && ref.file ? byPath.get(posix.normalize(posix.join(posix.dirname(doc.relativePath), ref.file))) : undefined;
}

/** The registries a document cites, by the domain and type its registryDomains names. */
const citedRegistries = (doc, docs) => Object.entries(doc.content?.registryDomains ?? {})
  .flatMap(([domain, types]) => docs.filter((d) => d.type === 'registry' && d.domain === domain && types.includes(d.content?.type)));

/**
 * What each context refers to in another: the records its fields name, by
 * foreign key or as a polymorphic reference's mapping, the schemas its
 * documents $ref from the other, and the other's registries it cites.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @returns {{ from: string, to: string, name: string }[]} By the context map's snake_case ids, each name once
 */
export function referenceFlows(docs) {
  const contexts = new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain).map((doc) => doc.domain));
  const byPath = new Map(docs.filter((doc) => doc.relativePath).map((doc) => [doc.relativePath, doc]));
  // The context a package's APIs are, when they're one.
  const contextOf = new Map();
  for (const doc of docs.filter((d) => d.type === 'openapi' && d.domain)) {
    contextOf.set(doc.package, contextOf.has(doc.package) && contextOf.get(doc.package) !== doc.domain ? null : doc.domain);
  }

  // The context a file is: the one it names, or else its package's.
  const ownerOf = (target) => (contexts.has(target.domain) ? target.domain : contextOf.get(target.package));

  const found = new Map();
  const add = (from, to, name) => {
    if (!to || from === to || !contexts.has(to)) return;
    found.set(`${from} ${to} ${name}`, { from: snake(from), to: snake(to), name });
  };
  const walk = (node, from) => {
    if (Array.isArray(node)) { node.forEach((item) => walk(item, from)); return; }
    if (!node || typeof node !== 'object') return;
    const relationship = node['x-relationship'];
    if (relationship && typeof relationship === 'object') {
      if (relationship.domain && relationship.resource !== 'Polymorphic') add(from, relationship.domain, relationship.resource);
      for (const target of Object.values(relationship.discriminator?.mapping ?? {})) {
        if (target && typeof target === 'object') add(from, target.domain, target.resource);
      }
    }
    for (const value of Object.values(node)) walk(value, from);
  };
  for (const doc of docs) {
    if (!contexts.has(doc.domain)) continue;
    for (const registry of citedRegistries(doc, docs)) add(doc.domain, registry.domain, `${registry.content.type} registry`);
    if (doc.type !== 'openapi') continue;
    walk(doc.content?.components, doc.domain);
    for (const ref of doc.refs ?? []) {
      const target = refTarget(doc, ref, byPath);
      if (target) add(doc.domain, ownerOf(target), ref.name ?? posix.basename(target.relativePath));
    }
  }
  return [...found.values()];
}

/**
 * Each pair of contexts that share a kernel, and the package they share.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @returns {{ contexts: [string, string], package: string }[]} Contexts by the context map's snake_case ids
 */
export function sharedKernels(docs) {
  const contexts = new Set(docs.filter((doc) => doc.type === 'openapi' && doc.domain).map((doc) => doc.domain));
  const withApi = new Set(docs.filter((doc) => doc.type === 'openapi' || doc.type === 'asyncapi').map((doc) => doc.package));
  const byPath = new Map(docs.filter((doc) => doc.relativePath).map((doc) => [doc.relativePath, doc]));

  // The packages each context's documents use: what their $refs name, and the
  // registries their annotations cite, by domain and type; but not a file
  // that names a context, which is that context's (referenceFlows).
  const uses = new Map();
  const use = (context, target) => {
    if (!target?.package || withApi.has(target.package) || contexts.has(target.domain)) return;
    if (!uses.has(context)) uses.set(context, new Set());
    uses.get(context).add(target.package);
  };
  for (const doc of docs) {
    if (!contexts.has(doc.domain) || !doc.relativePath) continue;
    for (const ref of doc.refs ?? []) {
      use(doc.domain, refTarget(doc, ref, byPath));
    }
    for (const registry of citedRegistries(doc, docs)) use(doc.domain, registry);
  }

  const byPackage = new Map();
  for (const [context, packages] of uses) {
    for (const name of packages) byPackage.set(name, [...(byPackage.get(name) ?? []), context]);
  }
  const kernels = [];
  for (const [name, users] of byPackage) {
    const sorted = [...new Set(users)].sort();
    sorted.forEach((a, i) => sorted.slice(i + 1).forEach((b) => kernels.push({ contexts: [snake(a), snake(b)], package: name })));
  }
  return kernels;
}

/**
 * A context's relationships with each other context: what passes each way,
 * events, API calls and references to records or schemas, and the packages
 * they share a kernel through.
 *
 * @param {{ domains: object[], events?: object[], apis?: object[], references?: object[], kernels?: object[] }} mapConfig - resolveConfig()
 * @param {string} domainId - The context's snake_case id
 * @returns {Map<string, { out: { name: string, type: 'event'|'api'|'reference' }[], in: { name: string, type: 'event'|'api'|'reference' }[], kernels: string[] }>} By partner id, sorted
 */
export function relationshipsOf(mapConfig, domainId) {
  const known = new Set((mapConfig.domains ?? []).map((d) => d.id));
  const partners = new Map();
  const of = (id) => {
    if (!partners.has(id)) partners.set(id, { out: [], in: [], kernels: [] });
    return partners.get(id);
  };
  const add = (from, to, item) => {
    if (from === to) return;
    if (from === domainId && known.has(to)) of(to).out.push(item);
    else if (to === domainId && known.has(from)) of(from).in.push(item);
  };
  for (const event of mapConfig.events ?? []) {
    for (const subscriber of [event.subscribers ?? []].flat()) add(event.publisher, subscriber, { name: event.name, type: 'event' });
  }
  for (const api of mapConfig.apis ?? []) {
    for (const caller of api.callers ?? []) add(caller, api.domain, { name: api.call, type: 'api' });
  }
  for (const reference of mapConfig.references ?? []) add(reference.from, reference.to, { name: reference.name, type: 'reference' });
  for (const { contexts: [a, b], package: name } of mapConfig.kernels ?? []) {
    if (a === domainId && known.has(b)) of(b).kernels.push(name);
    else if (b === domainId && known.has(a)) of(a).kernels.push(name);
  }
  return new Map([...partners].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Which way each thing that passes makes one context depend on the other: a
 * caller depends on the API it calls, a listener on the events it hears, and
 * a context on the records or schemas it uses.
 *
 * @param {{ out: object[], in: object[] }} flows - A partner's, from relationshipsOf
 * @returns {{ uses: object[], usedBy: object[] }} What the context depends on the partner for, and the partner on it
 */
export function dependencies({ out, in: inn }) {
  const dependsOnTarget = (item) => item.type !== 'event';
  return {
    uses: [...out.filter(dependsOnTarget), ...inn.filter((item) => !dependsOnTarget(item))],
    usedBy: [...inn.filter(dependsOnTarget), ...out.filter((item) => !dependsOnTarget(item))],
  };
}
