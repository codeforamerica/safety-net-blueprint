/**
 * A page that runs a mock of its own and the packages' web components on it:
 * the playground, and each context's Components tab. The mock is the picked
 * environment's, with Activity and sign-in, as on the API reference pages;
 * the components get the set's clients pointed at it, and their errors go to
 * Activity.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { inEnvironment } from './environments.js';
import { startMock, ORIGIN } from './start-mock.js';
import { hostMock, activitySwitch, askToSignIn, mockChanged } from './control-panel.js';
import { loggedFetch, logError, logFired, causeText } from './activity.js';

/** Who a page's own components call as (X-Caller-Id): a member of staff, as the playground's conversations are. */
export const CALLER = 'playground-staff';

/**
 * Start the page's own mock, in the environment picked in the top bar, with
 * Activity and asking to sign in where a call needs it.
 *
 * @param {{ scope: string, log: string, askIn: HTMLElement }} options - scope:
 *   the mock's folder; log: the page's own Activity log; askIn: where a call
 *   that needs someone signed in asks them
 * @returns {Promise<{ site: object, where: object, mock: () => object, restart: () => Promise<void> }>}
 *   restart: a fresh mock with the sample data
 */
export async function runOwnMock({ scope, log, askIn }) {
  const site = await inEnvironment({ scope });
  const where = { scope: site.scope, version: site.version, log };
  // Activity, like a browser's developer tools: closed until asked for, and
  // empty each visit, however the page was opened.
  activitySwitch({ contracts: site.contracts, ...where });
  const ask = askToSignIn(site, askIn);
  const start = (seed) => startMock({ contracts: site.contracts, ...where, seed, shared: false, ask });
  let running = await start(true);
  const host = {
    mock: () => running.mock,
    restart: async ({ seed }) => { running = await start(seed); hostMock({ ...host, seeded: seed, ms: running.ms }); },
    reroute: async () => {},
    seeded: true,
    ms: running.ms,
    keep: async () => {},
  };
  hostMock(host);
  return { site, where, mock: () => running.mock, restart: () => host.restart({ seed: true }) };
}

/**
 * Give the components inside an element the set's clients, pointed at the
 * page's mock: their requests logged in Activity, but not their reading what
 * happened, as an app does over and over; and what went wrong when a call
 * fails, which a component says only a few words about.
 *
 * @param {HTMLElement} element
 * @param {{ components: object, contracts: object, mock: () => object, where: object, calls?: object }} options -
 *   components: BlueprintComponents (lib/web-components.js); contracts: the
 *   environment's; calls: componentCalls (component-calls.js), to see each
 *   call the components make
 * @returns {{ clients: object, fetch: (request: Request) => Promise<Response> }} The clients, by
 *   context, and the logged fetch they send with, for the page's own requests
 */
export function provideClients(element, { components, contracts, mock, where, calls }) {
  const send = (request) => mock().fetch(request);
  const fetch = loggedFetch(calls ? calls.fetch(send) : send, where, {
    logs: (request) => request.method !== 'GET',
    logged: () => mockChanged(),
  });
  // Where the page's mock serves each context's API: its server's path in the
  // environment's contracts, as the mock mounts it (start-mock.js).
  const docs = extract(contracts, 'docs');
  const baseOf = (context) => {
    const api = docs.find((doc) => doc.type === 'openapi' && doc.domain === context && !doc.adapter);
    return `${ORIGIN}${api?.model?.servers?.[0]?.base ?? ''}`;
  };
  // The renderer set's styles, once on the page.
  if (!document.getElementById('renderers-style')) {
    document.head.append(Object.assign(document.createElement('style'), { id: 'renderers-style', textContent: components.RENDERERS_STYLE ?? '' }));
  }
  // What the components fire, as their manifests declare it, in Activity.
  for (const type of (components.events ?? []).filter((name) => name !== components.errorEvent)) {
    element.addEventListener(type, (event) => {
      logFired(where, { time: new Date().toISOString(), component: event.target.localName, type, detail: JSON.stringify(event.detail ?? null, null, 2) });
      mockChanged();
    });
  }
  element.addEventListener(components.errorEvent, ({ detail }) => {
    logError(where, { time: new Date().toISOString(), message: detail.message, cause: causeText(detail.cause) });
    mockChanged();
  });
  return { clients: components.provide(element, { baseOf, fetch, headers: { 'X-Caller-Id': CALLER } }).value, fetch };
}
