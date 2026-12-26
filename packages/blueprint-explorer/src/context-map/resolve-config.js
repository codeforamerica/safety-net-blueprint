/**
 * resolve-config.js
 *
 * The context map's domains, the events, calls and references between them,
 * and the kernels they share, from the contracts.
 */

import { eventFlows } from '../lib/events.js';
import { callFlows } from '../lib/calls.js';
import { sharedKernels, referenceFlows } from './relationships.js';

/**
 * The site's settings, with the domains and the events the contracts define,
 * for the context map. Nothing on the map is written by hand.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 * @param {object} config - The site's settings
 * @returns {Object} The settings, with `domains`, `events`, `apis`, `references` and `kernels` from the contracts
 */
export function resolveConfig(docs, config) {
  const snake = (domain) => String(domain).replace(/-/g, '_');
  return {
    ...config,
    domains: domainsFromContracts(docs),
    events: eventFlows(docs).map((event) => ({ ...event, publisher: snake(event.publisher), subscribers: event.subscribers.map(snake) })),
    apis: callFlows(docs).map((call) => ({ ...call, domain: snake(call.domain), callers: call.callers.map(snake) })),
    references: referenceFlows(docs),
    kernels: sharedKernels(docs),
  };
}

/**
 * The domains of a contract set, as the contracts have them.
 *
 * Which bounded contexts exist is a fact about the contracts, not an
 * editorial choice. When it was a hand-maintained list it drifted: the
 * published site drew two domains that had been deleted and omitted three
 * that existed, for five weeks, because nothing compared the list to the
 * documents it claimed to describe.
 *
 * Each domain's description is its API's `info.summary`, OpenAPI's short
 * description, or else the first sentence of its `info.description`; and its
 * entities the first of the resources its APIs define.
 *
 * @param {Array} docs loaded contract documents
 */
export function domainsFromContracts(docs) {
  const found = new Map();

  // A domain's own APIs before an adapter's, which describes what's behind them,
  // so its description is from what callers use.
  const ordered = [...docs].sort((a, b) => Number(Boolean(a.adapter)) - Number(Boolean(b.adapter)));
  for (const doc of ordered) {
    if (doc.type !== 'openapi') continue;
    const name = doc.content?.info?.['x-domain'] ?? doc.domain;
    if (!name) continue;

    const id = String(name).replace(/-/g, '_');
    const entry = found.get(id) ?? { id, label: titleCase(id), description: null, entities: new Set() };
    entry.description ??= shortDescription(doc.content?.info);
    for (const resource of doc.model?.resources ?? []) {
      if (resource.name) entry.entities.add(resource.name);
    }
    found.set(id, entry);
  }

  return [...found.values()]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(({ id, label, description, entities }) => ({
      id,
      label,
      ...(description ? { description } : {}),
      // The first few, in the order the APIs define them, as a box has room for.
      entities: [...entities].slice(0, MAX_ENTITIES),
    }));
}

/**
 * An API's short description: its `info.summary`, or the first sentence of
 * its `info.description`, on one line, without Markdown's code marks.
 *
 * @param {object} [info] - An OpenAPI document's info
 * @returns {string|null}
 */
function shortDescription(info) {
  const text = (info?.summary ?? info?.description ?? '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return info?.summary ? text : text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

/**
 * The framework's own domain, in every contract set: the event log, timers
 * and registries every domain uses. It isn't one of the set's domains, so
 * the Domains map leaves it out and doesn't count it, and the site's menu
 * lists it after them (site-menu.js).
 */
export const PLATFORM = 'platform';

/**
 * The set's own domains: every domain but the platform.
 *
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - The build
 */
export function ownDomains(docs) {
  return domainsFromContracts(docs).filter((domain) => domain.id !== PLATFORM);
}

/** `client_management` → `Client Management`. */
function titleCase(id) {
  return id.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/** How many of a domain's entities its box names. */
const MAX_ENTITIES = 3;

// ── Internal helpers ───────────────────────────────────────────────────────────



