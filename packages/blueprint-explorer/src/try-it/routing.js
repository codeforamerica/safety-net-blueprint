/**
 * Where the mock in a page sends its calls: the picked environment's routing,
 * or with `type: env`, every API to its address.
 *
 * The site's routing is what BlueprintExplorer.routing holds, in the mock
 * server's routing format: the routing file the explorer's settings name, bundled with
 * its handler modules (lib/environment-script.js), and whatever the site's script
 * adds (lib/site-script.js). With none, every call is answered in the page.
 * Where an API has several implementations, such as a transcription session
 * adapter for each service, each entry's match picks one per request: a
 * session's profile chooses its adapter.
 */

import { currentEnvironment } from './environments.js';

/**
 * The site's routing entries: the picked environment's (environments.js), or
 * before one is applied, as the site's script set them.
 */
export const siteRouting = () => currentEnvironment()?.routing?.entries ?? globalThis.BlueprintExplorer?.routing ?? [];

/**
 * What an entry covers, in routing's own terms: an operation, an API, or a
 * domain, `*` being every domain. Each entry names exactly one.
 */
export const entryName = (entry) => (entry.operation !== undefined ? [entry.operation].flat().join(', ') : entry.api ?? entry.domain);

/**
 * An entry's match, in words: `provider: whisper`. Entries for the same API
 * with different matches are different implementations of it.
 */
export const matchText = (entry) => Object.entries(entry.match ?? {})
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, value]) => `${path}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
  .join(', ');

/**
 * The file a site's routing names as an entry's handler, which the build
 * keeps beside the bundled module (lib/environment-script.js), so the control
 * panel can say what answers each entry.
 */
export const HANDLER_FILE = Symbol.for('blueprint-explorer.handler-file');

// ── An environment with nothing mocked ───────────────────────────────────────
//
// An environment whose routing is `type: env` mocks nothing: every call goes
// to its API's address in the environment's release, the server its env file
// gives it, with the page's path for the API taken off.

/** Marks an entry that sends calls to an API's address, with the address. */
const ADDRESS = Symbol('address');

const METHODS = ['get', 'put', 'post', 'patch', 'delete', 'head', 'options'];

/**
 * The headers an API's contract says its calls carry, lowercased: its header
 * parameters, the headers its security schemes name (`Authorization` for a
 * bearer token, OAuth or OpenID Connect; an API key's own header), and
 * `Content-Type` and `Accept`, which OpenAPI gives as bodies and responses.
 * Others the page adds, such as the mock's caller headers (X-Caller-Id), are
 * no server's: a real one's CORS would refuse the call over them.
 */
export function declaredHeaders(doc, docs) {
  const found = new Set(['accept', 'content-type']);
  const parameter = (node) => {
    if (typeof node?.$ref !== 'string') return node;
    if (node.$ref.startsWith('#/')) return node.$ref.slice(2).split('/').reduce((at, key) => at?.[key], doc.content);
    return doc.resolveRef?.(node.$ref, docs);
  };
  for (const item of Object.values(doc.content?.paths ?? {})) {
    for (const operation of [item, ...METHODS.map((method) => item?.[method])]) {
      for (const each of operation?.parameters ?? []) {
        const resolved = parameter(each);
        if (resolved?.in === 'header' && resolved.name) found.add(resolved.name.toLowerCase());
      }
    }
  }
  for (const scheme of Object.values(doc.content?.components?.securitySchemes ?? {})) {
    if (['http', 'oauth2', 'openIdConnect'].includes(scheme?.type)) found.add('authorization');
    if (scheme?.type === 'apiKey' && scheme.in === 'header' && scheme.name) found.add(scheme.name.toLowerCase());
  }
  return found;
}

/**
 * A handler sending one API's calls to its address, with the page's path for
 * it taken off, and only the headers its contract declares.
 */
const toAddress = ({ url, base, headers: declared }) => async (request) => {
  const incoming = new URL(request.url);
  const rest = incoming.pathname.startsWith(base) ? incoming.pathname.slice(base.length) : incoming.pathname;
  const target = `${url.replace(/\/$/, '')}${rest}${incoming.search}`;
  // Read first: a request's stream as a body needs HTTP/2 in Chrome.
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
  try {
    const headers = [...request.headers].filter(([name]) => declared.has(name.toLowerCase()));
    return await fetch(target, { method: request.method, headers, body });
  } catch (error) {
    // A browser says only "Failed to fetch" when the server doesn't allow the page's address.
    return Response.json({
      code: 'BAD_GATEWAY',
      message: `Could not reach ${new URL(target).origin}: ${error.message}. The server may not allow calls from this page (CORS), or may be down or unreachable from here.`,
    }, { status: 502 });
  }
};

/**
 * An entry for each API with an address, sending its calls there.
 *
 * @param {object[]} docs - The contract set, released for the environment
 * @returns {object[]}
 */
function toAddresses(docs) {
  return docs.filter((doc) => doc.type === 'openapi').flatMap((doc) => {
    const server = doc.model.servers[0];
    if (!server?.url) return [];
    // By the document's operations: a domain's APIs share an address, but an
    // adapter's are at an address of their own.
    const operation = Object.values(doc.content?.paths ?? {})
      .flatMap((item) => Object.values(item ?? {}).map((op) => op?.operationId)).filter(Boolean);
    if (!operation.length) return [];
    const entry = { operation, handler: toAddress({ url: server.url, base: server.base, headers: declaredHeaders(doc, docs) }) };
    entry[ADDRESS] = server.url;
    return [entry];
  });
}

/**
 * The routing the mock takes: the picked environment's, or with `type: env`,
 * every API to its address.
 *
 * @param {object[]} [docs] - The contract set, which `type: env` needs
 * @param {object|null} [environment] - The picked one
 * @returns {object[]}
 */
export function routingInUse(docs = [], environment = currentEnvironment()) {
  if (environment?.routing?.type === 'env') return toAddresses(docs);
  return siteRouting();
}

/**
 * The entry that sends an operation out of the page, if any: the narrowest
 * that covers it, as the mock's routing chooses — an operation over an API,
 * an API over a domain, a domain over everything.
 *
 * @param {object[]} routing - As routingInUse gives it
 * @param {{ operationId?: string, api?: string|null, domain?: string|null }} operation
 * @returns {object|null}
 */
export function entryFor(routing, { operationId, api, domain }) {
  // Asked about a whole API, with no operation, nothing names it by operation.
  const named = (entry) => Boolean(operationId && entry.operation) && [entry.operation].flat().includes(operationId);
  // An API declared within a domain is named with its domain.
  const isApi = (item) => Boolean(item.api) && item.api === api && item.domain === domain;
  // An entry's except leaves those domains, APIs and operations in the page.
  const covers = (entry) => !(entry.except ?? []).some((left) => isApi(left) || (!left.api && left.domain && left.domain === domain) || named(left));
  return routing.find(named)
    ?? routing.find((entry) => !entry.operation && isApi(entry) && covers(entry))
    ?? routing.find((entry) => entry.domain && entry.domain !== '*' && entry.domain === domain && covers(entry))
    ?? routing.find((entry) => entry.domain === '*' && covers(entry))
    ?? null;
}

/** Where an entry sends its calls, in words. */
export const destinationOf = (entry) => entry[ADDRESS] ?? entry.to ?? entry[HANDLER_FILE] ?? 'a handler in the site\'s script';

/** Whether a URL is this machine's: calls to it change nothing anyone else sees. */
export const isLocal = (url) => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname); } catch { return false; } };

/**
 * Where an environment with nothing mocked sends calls, when that isn't this
 * machine: what to name before a scenario runs many calls there, creating and
 * changing records. Null when every call stays here.
 *
 * @param {object[]} docs
 * @param {object|null} [environment] - The picked one
 * @returns {string|null}
 */
export function awayFrom(docs, environment = currentEnvironment()) {
  // Each host once: APIs on one host are one place to the reader.
  const origin = (url) => { try { return new URL(url).origin; } catch { return url; } };
  const away = routingInUse(docs, environment).map((entry) => entry[ADDRESS]).filter(Boolean).filter((url) => !isLocal(url)).map(origin);
  return away.length ? [...new Set(away)].join(', ') : null;
}
