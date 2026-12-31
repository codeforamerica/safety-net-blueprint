/**
 * What a playground page does in the browser (playground/build.js): run the
 * mock, as the environment picked in the header has it, with the scheduler a
 * deployment would have beside it, and give each of the package's demos what
 * any app takes from where it's deployed.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { operationIndex } from '@codeforamerica/blueprint-mock-server/server';
import { inEnvironment } from '../try-it/environments.js';
import { startMock, ORIGIN } from '../try-it/start-mock.js';
import { hostMock, activitySwitch, askToSignIn, mockChanged } from '../try-it/control-panel.js';
import { loggedFetch } from '../try-it/activity.js';
import { runScheduler } from '../try-it/scheduler.js';

/**
 * Run the page's mock, and mount each demo in its place on the page, an
 * element with its id as `data-demo`.
 *
 * @param {{ demos: Array<{ id: string, mount: Function }>, settings: object, scope: string, askIn: HTMLElement }} options -
 *   demos: the package's (its `./demos` export); settings: the set's for the
 *   package, each file a data: URL; scope: the mock's folder; askIn: where a
 *   call that needs someone signed in asks them
 */
export async function hostDemos({ demos, settings, scope, askIn }) {
  // The contracts as released for the environment picked in the header, with
  // its routing and sign-in, as on the API reference pages.
  const site = await inEnvironment({ scope });
  // Its Activity log is its own, apart from the API reference pages'.
  const where = { scope: site.scope, version: site.version, log: 'playground' };
  // Activity, like a browser's developer tools: closed until asked for, and
  // empty each visit, as the demo is, however the page was opened.
  activitySwitch({ contracts: site.contracts, ...where });
  const ask = askToSignIn(site, askIn);
  const docs = extract(site.contracts, 'docs');
  const operations = operationIndex(docs);

  // The mock, and the scheduler beside it, which fires the timers the
  // contracts ask for.
  const start = (seed) => startMock({ contracts: site.contracts, ...where, seed, shared: false, ask });
  let running = await start(true);
  const toMock = (request) => running.mock.fetch(request);
  let stopScheduler = runScheduler({ fetch: toMock, operations });
  const host = {
    mock: () => running.mock,
    restart: async ({ seed }) => {
      stopScheduler();
      running = await start(seed);
      stopScheduler = runScheduler({ fetch: toMock, operations });
      hostMock({ ...host, seeded: seed, ms: running.ms });
    },
    reroute: async () => {},
    seeded: true,
    ms: running.ms,
    keep: async () => {},
  };
  hostMock(host);

  // What any app is given where it's deployed: a fetch, here to the mock,
  // each call that changes something logged in Activity; where each
  // context's API is, the first of its own, not an adapter to an outside
  // service; the contracts; and the set's settings for the package.
  const apis = {};
  for (const doc of docs.filter((each) => each.type === 'openapi' && each.domain && !each.adapter)) {
    apis[doc.domain] ??= `${ORIGIN}${doc.model?.servers?.[0]?.base ?? ''}`;
  }
  const toApis = loggedFetch(toMock, where, { logs: (request) => request.method !== 'GET', logged: () => mockChanged() });
  const given = {
    fetch: appFetch(toApis),
    apis,
    contracts: site.contracts,
    settings,
  };
  for (const demo of demos) {
    const area = document.querySelector(`[data-demo="${CSS.escape(demo.id)}"]`);
    if (area) demo.mount(area, given);
  }
}

/**
 * The fetch an app is given, called as the browser's is: a call to the APIs,
 * at the mock's address, goes to the mock; anything else, such as a file's
 * data: URL, to the browser.
 *
 * @param {(request: Request) => Promise<Response>} toApis
 * @param {typeof fetch} [browser]
 */
export const appFetch = (toApis, browser = (request) => globalThis.fetch(request)) => (input, init) => {
  const request = new Request(input, init);
  return request.url.startsWith(ORIGIN) ? toApis(request) : browser(request);
};
