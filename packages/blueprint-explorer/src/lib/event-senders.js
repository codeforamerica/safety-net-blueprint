/**
 * Who publishes each event, for the pages that say so: the event catalog and
 * the API reference's resource pages. Both sit one directory under the
 * explorer's root, so the links work from either.
 *
 * A publisher is one of:
 *   - a state machine action, which emits it, linked to the call that runs it;
 *   - an endpoint, whose write publishes a resource's created, updated or deleted event;
 *   - the timer service, which publishes the callback a machine asked for.
 */

import { esc as h, titleCase, objectSlug } from './html.js';
import { apiPages, resourcePage, resourceOf, operationHref, domainOf } from './api-pages.js';

/** What sends an event, said as a path from its domain: Transcription › Transcript › close. */
export const pathLabel = (...parts) => parts.map(h).join(' › ');

/**
 * The endpoint whose write sends each resource's created, updated and deleted
 * event: the collection's POST, the item's PATCH and DELETE. Keyed by the
 * event's domain, resource and verb with the resource as objectSlug has it, so
 * `transcription.transcript_entry.created` finds TranscriptEntry.
 */
function writeEndpoints(apiDocs) {
  const endpoints = new Map();
  for (const doc of apiDocs) {
    const domain = domainOf(doc);
    if (!domain) continue;
    const paths = doc.content?.paths ?? {};
    for (const resource of doc.model?.resources ?? []) {
      if (!resource.name) continue;
      const collection = resource.paths.collection;
      const item = resource.paths.item;
      const writes = [['created', 'post', collection], ['updated', 'patch', item], ['deleted', 'delete', item]];
      for (const [verb, method, path] of writes) {
        if (!path || !paths[path]?.[method]) continue;
        // The event's own name has the resource in snake_case: TranscriptEntry → transcript_entry.
        const type = `${domain}.${resource.name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()}.${verb}`;
        endpoints.set(`${domain}.${objectSlug(resource.name)}.${verb}`, { domain, page: resourcePage(domain, resourceOf(paths[path][method], path)), method, path, type });
      }
    }
  }
  return endpoints;
}

/**
 * The endpoint that runs each state machine action, by its domain, machine
 * and action: the operation whose x-relationship names it.
 */
function actionEndpoints(apiDocs) {
  const endpoints = new Map();
  for (const doc of apiDocs) {
    const domain = domainOf(doc);
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const [method, operation] of Object.entries(item ?? {})) {
        const rel = operation?.['x-relationship'];
        if (rel?.type !== 'state-machine-action' || !rel.resource || !rel.id) continue;
        endpoints.set(`${rel.domain ?? domain}:${objectSlug(rel.resource)}:${rel.id}`, { page: resourcePage(domain, resourceOf(operation, path)), method, path });
      }
    }
  }
  return endpoints;
}

/**
 * @param {ReturnType<import('../contract-nav.js').buildEventIndex>} eventIndex
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {(type: string) => ({ kind: string, href?: string, label: string } | null)}
 *   The event's publisher, with a link to it where it has a page; null when no
 *   contract in the set sends it.
 */
export function eventSenders(eventIndex, apiDocs) {
  const endpoints = writeEndpoints(apiDocs);
  const actions = actionEndpoints(apiDocs);
  return (type) => {
    const emitter = eventIndex.emitters[type];
    if (emitter) {
      const endpoint = actions.get(`${emitter.domain}:${objectSlug(emitter.object)}:${emitter.action}`);
      return {
        kind: 'State machine action',
        href: endpoint ? operationHref(endpoint.page, endpoint.method, endpoint.path) : null,
        label: pathLabel(titleCase(emitter.domain), emitter.object, emitter.action),
      };
    }
    const [domain, resource, verb] = type.split('.');
    const endpoint = endpoints.get(`${domain}.${objectSlug(resource ?? '')}.${verb}`);
    if (endpoint) return {
      kind: 'Endpoint',
      href: operationHref(endpoint.page, endpoint.method, endpoint.path),
      label: pathLabel(titleCase(endpoint.domain), `${endpoint.method.toUpperCase()} ${endpoint.path}`),
    };
    if (eventIndex.timerCallbacks.has(type)) return { kind: 'timer', label: 'The timer service, when the timer fires' };
    // A machine that sends it when it receives another event.
    const reactions = eventIndex.reactors?.[type] ?? [];
    if (reactions.length) {
      const { domain, object } = reactions[0];
      const triggers = [...new Set(reactions.map((reaction) => reaction.trigger))];
      return { kind: 'reaction', label: `${pathLabel(titleCase(domain), object)}, when it receives ${triggers.map((t) => `<code>${h(t)}</code>`).join(' or ')}` };
    }
    return null;
  };
}

/**
 * The events something outside the contracts sends, such as a running
 * adapter: an AsyncAPI document marked external whose send operations name
 * another document's event channels.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} asyncapis
 * @returns {Map<string, { title: string, file: string }>} Event type → the sender's title and file
 */
export function externalSendersOf(asyncapis) {
  const senders = new Map();
  for (const doc of asyncapis) {
    const content = doc.content ?? {};
    if (content['x-relationship']?.type !== 'external') continue;
    for (const operation of Object.values(content.operations ?? {})) {
      if (operation?.action !== 'send') continue;
      const key = String(operation.channel?.$ref ?? '').split('/').pop();
      const ref = String(content.channels?.[key]?.$ref ?? '');
      const type = ref.includes('#/channels/') ? ref.slice(ref.indexOf('#/channels/') + '#/channels/'.length).replace(/~1/g, '/').replace(/~0/g, '~') : null;
      if (type) senders.set(type, { title: content.info?.title ?? doc.relativePath, file: doc.relativePath, domain: doc.domain, adapter: Boolean(doc.adapter) });
    }
  }
  return senders;
}

/**
 * The endpoint a state machine's call step calls, found by its operationId or
 * by its method and path, with what that endpoint sends: its resource's
 * created, updated or deleted event, or, for a state machine action, the
 * action it runs.
 *
 * `{ POST: 'eligibility/determinations' }` → the determinations collection's
 * POST, whose event is `eligibility.determination.created`.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} apiDocs
 * @returns {(request: object) => ({ label: string, href: string, event: string|null,
 *   relationship: { domain: string, resource: string, id: string }|null } | null)}
 */
export function callTargets(apiDocs) {
  const byId = new Map();
  const all = [];
  // Where the API reference documents each call; none for an adapter's (api-pages.js).
  const pageOf = apiPages(apiDocs);
  for (const doc of apiDocs) {
    const base = doc.model.servers[0]?.base ?? '';
    const domain = domainOf(doc);
    const writes = new Map([...writeEndpoints([doc]).values()].map((endpoint) => [`${endpoint.method} ${endpoint.path}`, endpoint.type]));
    for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
      for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
        const operation = item?.[method];
        if (!operation) continue;
        const relationship = operation['x-relationship'];
        const target = {
          method,
          segments: `${base}${path}`.split('/').filter(Boolean),
          label: `${method.toUpperCase()} ${base}${path}`,
          // What it does, in its own words, and whether it's an adapter's, which the reference doesn't document.
          summary: operation.summary ?? null,
          adapter: Boolean(doc.adapter),
          href: pageOf(domain, method, path) && operationHref(pageOf(domain, method, path), method, path),
          event: writes.get(`${method} ${path}`) ?? null,
          relationship: relationship?.type === 'state-machine-action' ? relationship : null,
        };
        all.push(target);
        if (operation.operationId) byId.set(operation.operationId, target);
      }
    }
  }
  const isParam = (segment) => /^\{.+\}$/.test(segment);
  return (request) => {
    if (!request || typeof request !== 'object') return null;
    if (request.operationId) return byId.get(request.operationId) ?? null;
    const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].find((m) => typeof request[m] === 'string');
    if (!method) return null;
    const segments = request[method].split('/').filter(Boolean);
    // A template's literal segments must match; its parameters match anything.
    // The one with the most literal segments wins: /entries/search over /entries/{id}.
    return all
      .filter((target) => target.method === method.toLowerCase() && target.segments.length === segments.length
        && target.segments.every((segment, i) => isParam(segment) || segment === segments[i]))
      .sort((a, b) => a.segments.filter(isParam).length - b.segments.filter(isParam).length)[0] ?? null;
  };
}
