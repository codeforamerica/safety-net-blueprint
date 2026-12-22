/**
 * Every route a contract set will have, and any two that claim one URL.
 *
 * A route comes from one of four places: an operation written in an OpenAPI
 * document, a state machine action, a composition's endpoint, or a ruleset's
 * endpoint. The last three choose their paths in their own documents, so
 * nothing about the OpenAPI document stops one landing on a path another
 * already has — and a server can serve only one of them. Checked here, at
 * validation, so it is caught for any implementation and not only when the
 * mock server boots, and caught between two endpoints in the same file too.
 *
 * Paths compare with their parameters' names ignored: `/applications/{id}` and
 * `/applications/{applicationId}` are one route.
 */

import { isDeprecated } from '../contract-types.js';

/** Operations resolve generates from another contract, which are counted from that contract instead. */
const GENERATED = new Set(['state-machine-action', 'composition', 'ruleset']);
const METHODS = ['get', 'put', 'post', 'patch', 'delete'];

/**
 * What an API document's routes are served under: its server's path. In the
 * build, before release fills in its address, the placeholder itself
 * (`${INTAKE_URL}`): documents that share one share an address in every
 * release, and documents that don't may be anywhere.
 */
const baseOf = (doc) => {
  const [server] = doc.model.servers;
  if (!server) return '';
  return server.url.includes('${') ? server.url : server.base;
};

const keyOf = (method, path) => `${method.toUpperCase()} ${path.replace(/\{[^}]+\}/g, '{}')}`;

/**
 * Routes two contracts, or two places in one, both claim.
 *
 * @param {{ docs: import('../types.js').Doc[], extracts: object }} input - The contract set and its extracts, as a validator reads them (defs/validators.yaml, Input)
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function duplicateRoutes({ docs, extracts }) {
  const routes = new Map();
  const add = (method, path, source, docPath) => {
    const key = keyOf(method, path);
    if (!routes.has(key)) routes.set(key, []);
    routes.get(key).push({ method: method.toUpperCase(), path, source, docPath });
  };

  // A document whose model can't be built is reported as unreadable-model.
  for (const doc of docs.filter((d) => d.type === 'openapi' && d.model && !isDeprecated(d.content))) {
    const base = baseOf(doc);
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of METHODS) {
        const operation = item?.[method];
        if (!operation || GENERATED.has(operation['x-relationship']?.type)) continue;
        add(method, `${base}${path}`, `${doc.relativePath ?? doc.path}`, doc.path);
      }
    }
  }

  // The extracts name documents by path.
  const byPath = new Map(docs.map((doc) => [doc.path, doc]));

  // Null when the set can't produce them, which is reported where attachment is decided.
  for (const { apiPath, resource, machine, domain, relativePath, stateMachine } of extracts.stateMachines ?? []) {
    const api = byPath.get(apiPath);
    if (!api || !resource) continue;
    const docPath = docs.find((d) => d.relativePath === relativePath)?.path ?? relativePath;
    for (const action of machine.actions ?? []) {
      add('post', `${baseOf(api)}${resource.paths.item}/${action.id}`,
        `the ${domain} state machine's "${action.id}" action (${relativePath ?? stateMachine.domain})`, docPath);
    }
  }

  for (const { domain, apiPath, relativePath, filePath } of extracts.compositions ?? []) {
    const api = byPath.get(apiPath);
    const base = api ? baseOf(api) : `/${domain}`;
    for (const [name, composition] of Object.entries(byPath.get(filePath)?.content?.compositions ?? {})) {
      const path = composition?.endpoint?.path;
      if (!path) continue;
      for (const method of composition.endpoint.methods ?? ['get']) {
        add(method, `${base}${path}`, `the ${domain} composition "${name}" (${relativePath ?? filePath})`, filePath);
      }
    }
  }

  for (const { domain, rulesets, relativePath, filePath } of extracts.rules ?? []) {
    for (const { name, path } of rulesets) {
      add('post', path, `the ${domain} ruleset "${name}" (${relativePath ?? filePath})`, filePath);
    }
  }

  const findings = [];
  for (const claims of routes.values()) {
    if (claims.length < 2) continue;
    const message = `${claims[0].method} ${claims[0].path} is claimed by ${claims.map((c) => c.source).join(' and ')}. ` +
      'A server can serve only one; give each its own path.';
    for (const docPath of new Set(claims.map((c) => c.docPath))) {
      findings.push({ rule: 'duplicate-route', message, path: docPath });
    }
  }
  return findings;
}
