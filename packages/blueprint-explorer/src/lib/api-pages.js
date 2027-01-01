/**
 * Where the API reference documents each operation: on its resource's page.
 * A resource is what an operation's first tag names, as an API groups its
 * operations, and its page is its domain's and the tag's:
 * transcription's "Transcription Sessions" tag is
 * api-reference/transcription-transcription-sessions.html.
 *
 * Every page that links to an operation finds its page here, so a link and
 * the page it leads to are named the same way.
 */

import { apiEndpointSlug, objectSlug, titleCase } from './html.js';
import { domainName, slugOf } from './names.js';
import { isHiddenResource } from './config.js';

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];


/**
 * An operation's resource: its first tag. Untagged, the path's second literal
 * segment, after the root collection, names it: /applications/{id}/review/…
 * is Review.
 *
 * @param {object} operation
 * @param {string} path
 * @returns {string}
 */
export function resourceOf(operation, path) {
  if (operation?.tags?.length) return operation.tags[0];
  const literal = path.split('/').filter((segment) => segment && !segment.startsWith('{'));
  return titleCase(literal[1] ?? literal[0] ?? 'Other');
}

/** A resource's page, without its extension: its domain's and its own name's. */
export function resourcePage(domain, resource) {
  return `${domain}-${slugOf(resource)}`;
}

/**
 * The OpenAPI documents the API reference documents: all but adapters, which
 * are for whoever connects an outside service, not for the API's callers.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 */
export const documented = (apiDocs) => apiDocs.filter((doc) => doc.type === 'openapi' && !doc.adapter);

/** An event's row on the page of the record it's about, or that receives it. */
export const eventAnchor = (type) => `event-${type}`;

/** An OpenAPI document's domain. */
export const domainOf = (doc) => doc.domain ?? doc.content?.info?.['x-domain'];

/**
 * Where a call's "In the guides" goes on its page: empty in the API
 * reference, since guides are a portal's, and filled by the portal once it
 * has built them (try-it/build.js).
 */
export const GUIDES_MARKER = { open: (operationId) => `<!-- guides ${operationId} -->`, close: '<!-- /guides -->' };
export const guidesMarker = (operationId) => `${GUIDES_MARKER.open(operationId)}${GUIDES_MARKER.close}`;


/**
 * Each operation's page, from the OpenAPI documents.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {(domain: string, method: string, path: string) => string|null} The page, without its extension
 */
export function apiPages(apiDocs) {
  const pages = apiPageIndex(apiDocs);
  return (domain, method, path) => pages.get(`${domain} ${method.toLowerCase()} ${path}`) ?? null;
}

/**
 * Each operation's page, as data: `domain method path` → page, for a page
 * that finds them in the browser (try-it/page.html).
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {Map<string, string>}
 */
export function apiPageIndex(apiDocs) {
  const pages = new Map();
  for (const doc of documented(apiDocs)) {
    const domain = domainOf(doc);
    if (!domain) continue;
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of HTTP_METHODS) {
        if (item?.[method]) pages.set(`${domain} ${method} ${path}`, resourcePage(domain, resourceOf(item[method], path)));
      }
    }
  }
  return pages;
}

/**
 * Every resource with a page, by its domain's name and its own, as the
 * settings name them: platform's Metrics tag is { domain: 'platform', name: 'metrics' }.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {{ domain: string, name: string, page: string }[]}
 */
export function resourcesOf(apiDocs) {
  const resources = new Map();
  for (const doc of documented(apiDocs)) {
    const domain = domainOf(doc);
    if (!domain) continue;
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of HTTP_METHODS) {
        if (!item?.[method]) continue;
        const name = slugOf(resourceOf(item[method], path));
        resources.set(`${domain} ${name}`, { domain: domainName(domain), name, page: resourcePage(domain, name) });
      }
    }
  }
  return [...resources.values()];
}

/**
 * Whether every resource of an OpenAPI document is hidden, so the site leaves
 * the whole API out.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc} doc
 * @param {[string, string][]} hidden - [domain, resource] pairs, from hiddenResources in config.js
 */
export function allHidden(doc, hidden) {
  const resources = resourcesOf([doc]);
  return resources.length > 0 && resources.every(({ domain, name }) => isHiddenResource(hidden, domain, name));
}

/**
 * An operation's link, from a page one folder under the site's root.
 *
 * @param {string} page - Its page, from apiPages or resourcePage
 */
export const operationHref = (page, method, path, base = '../api-reference') => `${base}/${page}.html#${apiEndpointSlug(method, path)}`;

/**
 * Each record's page: the page of the resource whose path serves it, found by
 * its domain and its name, as its schema has it (TranscriptEntry) or as its
 * events and state machine do (transcript_entry, Transcript).
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {(domain: string, name: string) => string|null} The page, without its extension
 */
export function recordPages(apiDocs) {
  const pages = new Map();
  for (const doc of documented(apiDocs)) {
    const domain = domainOf(doc);
    if (!domain) continue;
    for (const resource of doc.model?.resources ?? []) {
      if (!resource.name) continue;
      const path = [resource.paths.item, resource.paths.collection].find((each) => each && doc.content?.paths?.[each]);
      const operation = path && HTTP_METHODS.map((method) => doc.content.paths[path][method]).find(Boolean);
      if (operation) pages.set(`${domain} ${objectSlug(resource.name)}`, resourcePage(domain, resourceOf(operation, path)));
    }
  }
  return (domain, name) => pages.get(`${domain} ${objectSlug(name)}`) ?? null;
}

/**
 * Each event's row in the API reference, on the page of the record it's about,
 * which its type names: transcription.session.connected is on transcription's
 * sessions page.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {(type: string) => string|null} The page and the row's anchor, `page.html#anchor`
 */
export function eventPages(apiDocs) {
  const recordPage = recordPages(apiDocs);
  return (type) => {
    const [domain, object] = type.split('.').slice(-3, -1);
    const page = recordPage(domain, object ?? '');
    return page ? `${page}.html#${eventAnchor(type)}` : null;
  };
}
