/**
 * The control panel: docked beside every explorer page while Try it is on,
 * for the mock server running in the page.
 *
 * The Try it switch in the page's header turns it on and off
 * (lib/control-panel.js), as a browser's developer tools open beside a page.
 * It holds the activity log: each request sent and the events it set
 * off, the latest first (activity.js). It's a record of what happened, with
 * nothing in it to do but read it, filter it and Clear it, which empties
 * the log; a reload also puts back the sample records (lib/control-panel.js).
 *
 * On an API reference page, Try it also puts the environment picker, when
 * the site has more than one environment, and sign-in in the page's header,
 * since they decide where every call goes and who makes it.
 *
 * A page that runs the mock itself (the API reference, the Scenarios page)
 * hands it over with `hostMock`, so the panel shows that page's mock. On any
 * other page the panel starts one of its own when it first opens, with what
 * the last page left (records.js), and leaves what it holds for the next.
 */

import { signIn } from './sign-in.js';
import { signInPrompt, ADAPTER_STYLE } from './adapter-panel.js';
import { extract } from '@codeforamerica/blueprint-core/browser';
import { startMock, ORIGIN } from './start-mock.js';
import { trailFor, eventLines, followedFrom, HAPPENED_STYLE } from './event-trail.js';
import { activityOf, clearActivity } from './activity.js';
import { WHAT_RAN_STYLE } from './what-ran.js';


const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

const STYLE = `
  #mock-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 1000; width: var(--mock-panel-width, 30rem); max-width: 100vw;
    background: #fff; border-left: 1px solid #d9d6ee; overflow: auto; font: 14px/1.5 system-ui, sans-serif; color: #1a1a1a; display: none; }
  #mock-panel.open { display: block; }
  /* Narrow, docked along the bottom, the page above it its full width. */
  @media (max-width: 1200px) {
    #mock-panel { top: auto; left: 0; width: 100vw; height: var(--mock-panel-height, 40vh); border-left: 0; border-top: 1px solid #d9d6ee;
      display: none; flex-direction: column; overflow: hidden; }
    #mock-panel.open { display: flex; }
    #mock-panel .mp-head { position: static; flex: none; }
    /* Side by side, each scrolling on its own. */
    #mock-panel .mp-body { flex: 1; min-height: 0; overflow: auto; }
  }
  /* Drag handle on the panel's edge, like the sash between VS Code's panes. Fixed, so scrolling the panel doesn't move it. */
  #mock-panel-resize { position: fixed; top: 0; bottom: 0; right: calc(var(--mock-panel-width, 30rem) - 4px); width: 8px;
    cursor: col-resize; z-index: 1001; display: none; }
  #mock-panel-resize.open { display: block; }
  #mock-panel-resize::after { content: ''; position: absolute; top: 50%; left: 2px; width: 4px; height: 36px; margin-top: -18px;
    border-radius: 2px; background: #b9b3e3; }
  #mock-panel-resize:hover, #mock-panel-resize.dragging { background: rgba(43,26,120,.18); }
  #mock-panel-resize:hover::after, #mock-panel-resize.dragging::after { background: var(--color-primary); }
  @media (max-width: 1200px) {
    #mock-panel-resize { top: auto; left: 0; right: 0; bottom: calc(var(--mock-panel-height, 40vh) - 4px); width: auto; height: 8px; cursor: row-resize; }
    #mock-panel-resize::after { top: 2px; left: 50%; width: 36px; height: 4px; margin-top: 0; margin-left: -18px; }
  }
  #mock-panel .mp-head { position: static; flex: none; }
    /* Side by side, each scrolling on its own. */
    #mock-panel .mp-body { flex: 1; min-height: 0; overflow: auto; }
  }
  /* Drag handle on the panel's edge, like the sash between VS Code's panes. Fixed, so scrolling the panel doesn't move it. */
  #mock-panel-resize { position: fixed; top: 0; bottom: 0; right: calc(var(--mock-panel-width, 30rem) - 4px); width: 8px;
    cursor: col-resize; z-index: 1001; display: none; }
  #mock-panel-resize.open { display: block; }
  #mock-panel-resize::after { content: ''; position: absolute; top: 50%; left: 2px; width: 4px; height: 36px; margin-top: -18px;
    border-radius: 2px; background: #b9b3e3; }
  #mock-panel-resize:hover, #mock-panel-resize.dragging { background: rgba(43,26,120,.18); }
  #mock-panel-resize:hover::after, #mock-panel-resize.dragging::after { background: var(--color-primary); }
  @media (max-width: 1200px) {
    #mock-panel-resize { top: auto; left: 0; right: 0; bottom: calc(var(--mock-panel-height, 40vh) - 4px); width: auto; height: 8px; cursor: row-resize; }
    #mock-panel-resize::after { top: 2px; left: 50%; width: 36px; height: 4px; margin-top: 0; margin-left: -18px; }
  }
  #mock-panel .mp-head { position: static; flex: none; }
    /* Side by side, each scrolling on its own. */
    #mock-panel .mp-body { flex: 1; min-height: 0; overflow: auto; }
  }
  /* Drag handle on the panel's edge, like the sash between VS Code's panes. Fixed, so scrolling the panel doesn't move it. */
  #mock-panel-resize { position: fixed; top: 0; bottom: 0; right: calc(var(--mock-panel-width, 30rem) - 4px); width: 8px;
    cursor: col-resize; z-index: 1001; display: none; }
  #mock-panel-resize.open { display: block; }
  #mock-panel-resize::after { content: ''; position: absolute; top: 50%; left: 2px; width: 4px; height: 36px; margin-top: -18px;
    border-radius: 2px; background: #b9b3e3; }
  #mock-panel-resize:hover, #mock-panel-resize.dragging { background: rgba(43,26,120,.18); }
  #mock-panel-resize:hover::after, #mock-panel-resize.dragging::after { background: var(--color-primary); }
  @media (max-width: 1200px) {
    #mock-panel-resize { top: auto; left: 0; right: 0; bottom: calc(var(--mock-panel-height, 40vh) - 4px); width: auto; height: 8px; cursor: row-resize; }
    #mock-panel-resize::after { top: 2px; left: 50%; width: 36px; height: 4px; margin-top: 0; margin-left: -18px; }
  }
  #mock-panel .mp-head { position: static; flex: none; }
    /* Side by side, each scrolling on its own. */
    #mock-panel .mp-body { flex: 1; min-height: 0; overflow: auto; }
  }
  /* Drag handle on the panel's edge, like the sash between VS Code's panes. Fixed, so scrolling the panel doesn't move it. */
  #mock-panel-resize { position: fixed; top: 0; bottom: 0; right: calc(var(--mock-panel-width, 30rem) - 4px); width: 8px;
    cursor: col-resize; z-index: 1001; display: none; }
  #mock-panel-resize.open { display: block; }
  #mock-panel-resize::after { content: ''; position: absolute; top: 50%; left: 2px; width: 4px; height: 36px; margin-top: -18px;
    border-radius: 2px; background: #b9b3e3; }
  #mock-panel-resize:hover, #mock-panel-resize.dragging { background: rgba(43,26,120,.18); }
  #mock-panel-resize:hover::after, #mock-panel-resize.dragging::after { background: var(--color-primary); }
  @media (max-width: 1200px) {
    #mock-panel-resize { top: auto; left: 0; right: 0; bottom: calc(var(--mock-panel-height, 40vh) - 4px); width: auto; height: 8px; cursor: row-resize; }
    #mock-panel-resize::after { top: 2px; left: 50%; width: 36px; height: 4px; margin-top: 0; margin-left: -18px; }
  }
  #mock-panel .mp-head { position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between;
    padding: 12px 16px; background: var(--color-primary); color: #fff; font-weight: 700; }
  #mock-panel .mp-close { background: none; border: 0; color: #fff; font-size: 20px; line-height: 1; cursor: pointer; padding: 0 4px; }
  #mock-panel .mp-body { padding: 16px; }
  #mock-panel .mp-about { margin: 0 0 1rem; padding-bottom: .75rem; border-bottom: 1px solid #e2e2e2; }
  #mock-panel .mp-about > summary { cursor: pointer; font-weight: 700; font-size: .95rem; }
  #mock-panel .mp-about > .mp-lede { margin-top: .5rem; }
  #mock-panel .mp-lede { color: #555; margin: 0 0 1rem; }
  #mock-panel .mp-stats { border: 1px solid #e2e2e2; border-radius: 6px; padding: .7rem .9rem; margin: 0 0 1rem; }
  #mock-panel .mp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .1rem 1.2rem; }
  #mock-panel .mp-stat { display: flex; gap: .45rem; font-size: .82rem; color: #555; }
  #mock-panel .mp-stat .n { font-family: ui-monospace, Menlo, monospace; min-width: 1.6rem; text-align: right; color: #1a1a1a; }
  #mock-panel .mp-lead { font-size: .95rem; font-weight: 600; color: #1a1a1a; }
  #mock-panel .mp-lead .n { color: #2b6cb0; min-width: 2.2rem; }
  #mock-panel .mp-headline { padding-bottom: .5rem; margin-bottom: .5rem; border-bottom: 1px solid #e2e2e2; }
  #mock-panel .mp-status { font-size: .85rem; color: #555; margin: 0 0 .6rem; }
  #mock-panel .mp-none, #mock-panel .mp-note { font-size: .85rem; color: #777; margin: 0; }
  #mock-panel .happened { margin-top: 0; }
  #mock-panel .happened-under { padding-left: 16px; border-left: 2px solid #eeeaf8; margin: 0 0 4px 4px; }
  #mock-panel .happened-bad { color: #b42318; }
  /* The send a reference page's "see in Activity" link opened. */
  #mock-panel details.happened-event.mp-picked > summary { background: #eeeaf8; border-radius: 3px; }
  #mock-panel .mp-filters { display: flex; gap: 4px; align-items: center; margin-bottom: .5rem; }
  #mock-panel .mp-filter { font: 600 11px system-ui, sans-serif; padding: 1px 10px; border-radius: 3px; border: 1px solid #c7c4ea; background: #fff; color: var(--color-primary); cursor: pointer; }
  #mock-panel .mp-filter[aria-pressed="true"] { background: var(--color-primary); color: #fff; border-color: var(--color-primary); }
  #mock-panel .mp-clear { margin-left: auto; font: 600 11px system-ui, sans-serif; padding: 1px 10px; border-radius: 3px;
    border: 1px solid var(--color-primary); background: #fff; color: var(--color-primary); cursor: pointer; }
`;

// How many events the log shows: the mock's list hands back at most this many at once.
const LOG_SIZE = 100;

// What a contract set is made of, by kind. Shared schema fragments aren't
// counted: each of these declares behavior.
const CONTRACTS = [
  ['openapi', 'API', 'APIs'],
  ['state-machine', 'state machine', 'state machines'],
  ['rules', 'ruleset', 'rulesets'],
  ['compositions', 'composition', 'compositions'],
  ['asyncapi', 'event catalog', 'event catalogs'],
  ['annotations', 'annotation set', 'annotation sets'],
  ['registry', 'registry', 'registries'],
  ['sla-types', 'SLA definition', 'SLA definitions'],
];

/**
 * The mock the panel shows: the page's, once it hands it over, else its own.
 * @type {{ mock: () => object, restart: (options: { seed: boolean }) => Promise<void>,
 *   reroute: () => Promise<void>, seeded: boolean, ms: number, keep: () => Promise<void>,
 *   changed?: () => Promise<unknown> } | null}
 */

let host = null;
let own = null;
let options = null;
let panel = null;

/**
 * Show the mock again, if the panel is open: the page sent it something.
 */
export function mockChanged() {
  if (panel?.classList.contains('open')) render();
  else openOnActivity?.();
}

// On a page whose point is watching calls happen, Activity opening the first
// time something happens: set by activitySwitch, and gone once it has, or
// once the person has switched it either way.
let openOnActivity = null;

/**
 * Hand the panel the page's mock, each time the page starts it.
 *
 * @param {{ mock: () => object, restart: (options: { seed: boolean }) => Promise<void>,
 *   reroute: () => Promise<void>, seeded: boolean, ms: number,
 *   keep: () => Promise<void>, changed?: () => Promise<unknown> }} given - The
 *   mock as it is now; how to start it over; how to start it again, records
 *   and stubs kept, when its routing changes; whether it started with the
 *   sample records, and how long it took to build (start-mock.js); how to save
 *   it for the next page; and what the page does when the panel changes it
 */
export function hostMock(given) {
  host = given;
  if (panel?.classList.contains('open')) render();
}

/**
 * Open the activity log at a request Try it sent, by when it was sent: the
 * reference page's "see in Activity" link under a response.
 *
 * @param {string} time - The request's time, as activity.js logged it
 */
export async function showInActivity(time) {
  if (!panel?.classList.contains('open')) return;
  shownKinds = 'all';
  await render();
  for (const row of panel.querySelectorAll('details.mp-picked')) row.classList.remove('mp-picked');
  const row = panel.querySelector(`details[data-request="${CSS.escape(time)}"]`);
  if (!row) return;
  row.open = true;
  row.classList.add('mp-picked');
  row.scrollIntoView({ block: 'nearest' });
}

/** A mock of the panel's own, for a page that runs none, with what the last page left. */
async function startOwn({ seed, restore }) {
  const session = await startMock({ contracts: options.contracts, scope: options.scope, version: options.version, seed, restore });
  own = {
    ...session,
    mock: () => session.mock,
    restart: ({ seed: again }) => startOwn({ seed: again, restore: false }),
    reroute: () => startOwn({ seed: session.seeded, restore: true }),
  };
}

const stat = (count, label, className = '') => {
  const row = el('div', '', `mp-stat ${className}`.trim());
  row.append(el('span', String(count), 'n'), el('span', label));
  return row;
};

/** A request to the mock the panel shows. */
const send = (running, method, path, body) => running.mock().fetch(new Request(ORIGIN + path, {
  method, body: body ? JSON.stringify(body) : undefined, headers: body ? { 'Content-Type': 'application/json' } : {},
}));

const json = async (response) => (response.ok ? response.json() : null);

/** Which of the activity log's kinds it shows. */
let shownKinds = 'all';
const KINDS = [['all', 'All'], ['requests', 'Requests'], ['events', 'Events'], ['components', 'Components'], ['errors', 'Errors']];

/** A request sent, opening to its body, the response and what it ran. */
function requestLine(request, trail) {
  const row = el('details', '', 'happened-event');
  row.dataset.request = request.time;
  const outcome = request.status === null ? `not sent: ${request.error ?? ''}` : `${request.status}${request.ms !== undefined ? ` · ${request.ms} ms` : ''}`;
  const summary = el('summary');
  summary.append(el('span', `${request.method} ${request.path}`, 'happened-type'), el('span', `  → ${outcome}`, request.ok ? 'happened-subject' : 'happened-bad'));
  row.append(summary);
  if (request.body) row.append(el('div', 'Request', 'happened-heading'), el('pre', request.body, 'happened-body'));
  if (request.shown) row.append(el('div', 'Response', 'happened-heading'), el('pre', request.shown, 'happened-body'));
  const ran = request.status === null ? null : trail.forRequest(request);
  if (ran) row.append(ran);
  return row;
}

/** An error a component on the page reported, opening to what went wrong. */
function errorLine(error) {
  const row = el('details', '', 'happened-event');
  const summary = el('summary');
  summary.append(el('span', error.message, 'happened-bad'));
  row.append(summary, el('div', 'What went wrong', 'happened-heading'), el('pre', error.cause, 'happened-body'));
  return row;
}

/** What a story's play did with its component, as a person would. */
function playedLine(played) {
  const row = el('div', '', 'happened-event');
  row.append(el('span', `Play: ${played.action}`, 'happened-type'), el('span', `  in "${played.story}"`, 'happened-subject'));
  return row;
}

/** An event a component on the page fired, opening to its detail. */
function firedLine(fired) {
  const row = el('details', '', 'happened-event');
  const summary = el('summary');
  summary.append(el('span', fired.type, 'happened-type'), el('span', `  from <${fired.component}>`, 'happened-subject'));
  row.append(summary, el('div', 'Detail', 'happened-heading'), el('pre', fired.detail, 'happened-body'));
  return row;
}

/**
 * Everything that happened in the mock, the latest first: each request Try
 * it sent with the events it set off under it, and the events nothing logged
 * set off, such as a timer firing, on their own; and the events the page's
 * components fired, what a story's play did with them, and the errors they
 * reported. Clear empties it.
 */
function activitySection(running, events) {
  const docs = extract(options.contracts, 'docs');
  const trail = trailFor(docs, { scope: options.scope, routes: running.mock().routes });
  const { requests, errors, fired, played, clearedAt } = activityOf(options);
  const since = clearedAt ? events.filter((event) => !event.time || event.time >= clearedAt) : events;

  const bar = el('div', '', 'mp-filters');
  for (const [kind, label] of KINDS) {
    const button = Object.assign(el('button', label, 'mp-filter'), { type: 'button' });
    button.setAttribute('aria-pressed', String(shownKinds === kind));
    button.onclick = () => { shownKinds = kind; render(); };
    bar.append(button);
  }
  const clear = Object.assign(el('button', 'Clear', 'mp-clear'), { type: 'button' });
  clear.onclick = () => { clearActivity(options); render(); };

  const box = el('div', '', 'happened');
  if (shownKinds === 'events') {
    box.append(...eventLines(since, { trail, newestFirst: true }));
  } else if (shownKinds === 'components') {
    const both = [...fired.map((each) => ({ time: each.time, line: firedLine(each) })), ...played.map((each) => ({ time: each.time, line: playedLine(each) }))];
    box.append(...both.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0)).map((each) => each.line));
  } else if (shownKinds === 'errors') {
    box.append(...[...errors].reverse().map(errorLine));
  } else {
    // Each request's events, by the trace it sent them with, and what followed from them.
    const claimed = new Set();
    const items = requests.map((request) => {
      const own = since.filter((event) => event.id === request.eventId || (request.traceparent && event.traceparent === request.traceparent));
      const all = [...own, ...followedFrom(own.map((event) => event.id), since).filter((event) => !own.includes(event))];
      for (const event of all) claimed.add(event.id);
      return { time: request.time, request, events: all };
    });
    if (shownKinds === 'all') {
      // The events no request set off, each with what followed from it.
      const loose = since.filter((event) => !claimed.has(event.id));
      const looseIds = new Set(loose.map((event) => event.id));
      for (const root of loose.filter((event) => !looseIds.has(event.causationid))) {
        const group = [root, ...followedFrom([root.id], loose)];
        items.push({ time: root.time ?? '', events: group });
      }
      for (const error of errors) items.push({ time: error.time, error, events: [] });
      for (const each of fired) items.push({ time: each.time, fired: each, events: [] });
      for (const each of played) items.push({ time: each.time, played: each, events: [] });
    }
    items.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0));
    for (const item of items) {
      if (item.error) {
        box.append(errorLine(item.error));
        continue;
      }
      if (item.fired) {
        box.append(firedLine(item.fired));
        continue;
      }
      if (item.played) {
        box.append(playedLine(item.played));
        continue;
      }
      if (!item.request) {
        box.append(...eventLines(item.events, { trail }));
        continue;
      }
      box.append(requestLine(item.request, trail));
      if (shownKinds === 'all' && item.events.length) {
        const under = el('div', '', 'happened-under');
        under.append(...eventLines(item.events, { trail }));
        box.append(under);
      }
    }
  }
  const empty = !box.childElementCount;
  // Clear shows only when there's something to clear.
  if (!empty) bar.append(clear);
  return [bar, empty ? el('p', 'No activity yet.', 'mp-none') : box];
}

/** What the mock was built from, and the activity log. */
async function render() {
  const body = panel.querySelector('.mp-body');
  const running = host ?? own;
  if (!running) {
    body.replaceChildren(el('p', 'Starting the mock…', 'mp-status'));
    return;
  }
  // What it is and what went into it, folded, at the top.
  const about = el('details', '', 'mp-about');
  about.open = Boolean(body.querySelector('details.mp-about[open]'));
  about.append(el('summary', 'Not your average Mock Server'), Object.assign(el('p', '', 'mp-lede'), {
    innerHTML: 'An entire server, generated from a set of contracts, running in this tab. <b>No custom code.</b> '
      + 'Everything is derived on the fly when the server boots, so what you see here is what these contracts say, and nothing else.',
  }));
  const docs = extract(options.contracts, 'docs');
  const kinds = new Map();
  for (const doc of docs) kinds.set(doc.type, (kinds.get(doc.type) ?? 0) + 1);
  const total = CONTRACTS.reduce((n, [type]) => n + (kinds.get(type) ?? 0), 0);
  const examples = docs.filter((doc) => doc.type === 'mock-data')
    .reduce((n, doc) => n + Object.keys(doc.content ?? {}).length, 0);

  const stats = el('div', '', 'mp-stats');
  const headline = el('div', '', 'mp-grid mp-headline');
  headline.append(stat(total, 'contracts', 'mp-lead'), stat(running.mock().routes.size, 'routes', 'mp-lead'));
  const breakdown = el('div', '', 'mp-grid');
  for (const [type, one, many] of CONTRACTS) {
    const count = kinds.get(type);
    if (count) breakdown.append(stat(count, count === 1 ? one : many));
  }
  stats.append(headline, breakdown);
  about.append(stats, el('p', `Built in ${running.ms} ms, ${running.seeded ? `with ${examples} sample records` : 'empty'}. `
    + 'Reloading the page puts back the sample records.', 'mp-status'));

  // The latest events, in the order they happened. Read oldest first from
  // where the latest begin, rather than newest first and turned around:
  // events sent in the same millisecond, such as a timer's request and its
  // cancellation, would come out the wrong way round.
  const logged = (await json(await send(running, 'GET', '/platform/events?limit=1')))?.total ?? 0;
  const listed = await json(await send(running, 'GET', `/platform/events?sort=time&offset=${Math.max(0, logged - LOG_SIZE)}&limit=${LOG_SIZE}`));
  const events = listed?.items ?? [];
  // Drawn again, an event opened stays open.
  const opened = new Set([...body.querySelectorAll('details[open][data-event]')].map((row) => row.dataset.event));
  const openedRequests = new Set([...body.querySelectorAll('details[open][data-request]')].map((row) => row.dataset.request));
  const picked = body.querySelector('details.mp-picked')?.dataset.request;
  body.replaceChildren(about, ...activitySection(running, events));
  for (const row of body.querySelectorAll('details[data-event]')) row.open = opened.has(row.dataset.event);
  for (const row of body.querySelectorAll('details[data-request]')) {
    row.open = openedRequests.has(row.dataset.request);
    if (row.dataset.request === picked) row.classList.add('mp-picked');
  }
}

// The panel's size, kept for this browser, as an editor keeps its side bar's.
const SIZE_KEY = 'blueprint-mock-panel-size';
const docked = () => matchMedia('(max-width: 1200px)').matches;
const storedSize = () => { try { return JSON.parse(localStorage.getItem(SIZE_KEY) ?? 'null') ?? {}; } catch { return {}; } };

/**
 * The edge the page meets, dragged to resize the panel: its width beside the
 * page, or its height docked along the bottom.
 */
function resizeHandle() {
  const handle = el('div');
  handle.id = 'mock-panel-resize';
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-label', 'Resize the mock server panel');
  for (const property of ['--mock-panel-width', '--mock-panel-height']) {
    const size = storedSize()[property];
    if (size) document.documentElement.style.setProperty(property, size);
  }
  handle.onpointerdown = (down) => {
    down.preventDefault();
    handle.setPointerCapture(down.pointerId);
    handle.classList.add('dragging');
    const bottom = docked();
    const move = (event) => {
      const size = bottom
        ? `${Math.round(Math.min(Math.max(innerHeight - event.clientY, 160), innerHeight * 0.9))}px`
        : `${Math.round(Math.min(Math.max(innerWidth - event.clientX, 280), innerWidth * 0.85))}px`;
      document.documentElement.style.setProperty(bottom ? '--mock-panel-height' : '--mock-panel-width', size);
    };
    const up = () => {
      handle.classList.remove('dragging');
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      const property = bottom ? '--mock-panel-height' : '--mock-panel-width';
      try { localStorage.setItem(SIZE_KEY, JSON.stringify({ ...storedSize(), [property]: document.documentElement.style.getPropertyValue(property) })); } catch { /* this page only */ }
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  };
  return handle;
}

/**
 * How a call that needs the visitor signed in asks them first, in `askIn`,
 * as an operation's Try it panel does: for startMock's `ask`, on a page that
 * runs a mock of its own, the playground. Who's signed in shows in the top
 * bar (top-bar.js), which hears them sign in.
 *
 * @param {{ contracts: object, scope: string }} site - As inEnvironment gave it
 * @param {HTMLElement} askIn - Where the request to sign in is shown
 * @returns {(call: { operationId: string, scheme: object }) => Promise<object|null>}
 */
export function askToSignIn(site, askIn) {
  document.head.append(Object.assign(el('style'), { textContent: ADAPTER_STYLE }));
  return (call) => new Promise((done) => askIn.replaceChildren(signInPrompt({
    call,
    signIn: () => signIn(call.scheme, site),
    done,
  })));
}

const SWITCH_STYLE = `
  #activity-switch { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font: 600 12px system-ui, sans-serif; color: #fff;
    background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.3); border-radius: 100px; padding: 2px 4px 2px 10px; cursor: pointer; }
  #activity-switch .knob { width: 28px; height: 16px; border-radius: 8px; background: rgba(255,255,255,.3); position: relative; }
  #activity-switch .knob::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: left .15s; }
  #activity-switch[aria-checked="true"] .knob { background: #22c55e; }
  #activity-switch[aria-checked="true"] .knob::after { left: 14px; }
  html[data-try-it="on"] body { padding-right: var(--mock-panel-width, 30rem); }
  @media (max-width: 1200px) { html[data-try-it="on"] body { padding-right: 0; padding-bottom: var(--mock-panel-height, 40vh); } }
`;

/**
 * The Activity switch, in the page's breadcrumb bar, for a page that runs a
 * mock of its own and sends to it itself: the playground and Scenarios.
 * It opens the first time something happens, since what happens is what
 * these pages show, and stays as the person leaves it after that. Each visit
 * starts with an empty log, since the page's mock starts over too.
 *
 * @param {{ contracts: object, version: string, scope: string, log: string }} given - As
 *   for setTryIt, with the name the page's log is kept under (activity.js)
 */
export function activitySwitch(given) {
  clearActivity(given);
  document.head.append(Object.assign(el('style'), { textContent: SWITCH_STYLE }));
  const toggle = Object.assign(el('button'), { id: 'activity-switch', type: 'button' });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-controls', 'mock-panel');
  toggle.append('Activity', el('span', '', 'knob'));
  const show = (on) => { document.documentElement.dataset.tryIt = on ? 'on' : 'off'; toggle.setAttribute('aria-checked', String(on)); };
  toggle.onclick = () => { openOnActivity = null; const on = toggle.getAttribute('aria-checked') !== 'true'; show(on); setTryIt(on, given); };
  addEventListener('try-it', (event) => { openOnActivity = null; show(event.detail.on); });
  document.querySelector('.page-controls')?.append(toggle);
  show(false);
  // Open the first time something happens, since what happens is what these
  // pages show; the person can close it, and it stays as they leave it.
  openOnActivity = () => { openOnActivity = null; show(true); setTryIt(true, given); };
}

/**
 * Turn Try it on, docking the panel beside the page, or off. The first time
 * on a page that runs no mock of its own, it starts one.
 *
 * @param {boolean} on
 * @param {{ contracts: object, version: string, scope: string }} given - The
 *   contract set, its version, and the mock's folder, where records are kept
 */
export async function setTryIt(on, given) {
  options ??= given;
  if (!panel) {
    document.head.append(Object.assign(el('style'), { textContent: STYLE + HAPPENED_STYLE + WHAT_RAN_STYLE }));
    panel = el('aside');
    panel.id = 'mock-panel';
    panel.setAttribute('aria-label', 'Mock server');
    const head = el('div', '', 'mp-head');
    const close = el('button', '×', 'mp-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Turn off Try it');
    // The switch hears it, and remembers it for the tab.
    close.onclick = () => {
      setTryIt(false);
      dispatchEvent(new CustomEvent('try-it', { detail: { on: false } }));
    };
    head.append(el('span', 'Mock server · Activity'), close);
    panel.append(head, el('div', '', 'mp-body'));
    document.body.append(panel, resizeHandle());
  }
  panel.classList.toggle('open', on);
  document.getElementById('mock-panel-resize')?.classList.toggle('open', on);
  if (!on) return;
  render();
  if (!host && !own) {
    await startOwn({ seed: true, restore: true });
    render();
  }
}
