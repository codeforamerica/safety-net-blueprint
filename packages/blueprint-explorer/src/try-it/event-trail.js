/**
 * What happened: the events something set off, as the mock logged them, for
 * Activity (control-panel.js). Each event names its subscribers, each opening
 * to the logic it ran (what-ran.js).
 */

import { whatRanFor } from './what-ran.js';

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

export const HAPPENED_STYLE = `
  .happened { margin-top: 10px; font: var(--code-sm) var(--font-mono); }
  .happened .happened-title { font: 700 var(--text-xs) var(--font-sans); color: #333; margin-bottom: 4px; }
  .happened .happened-event { white-space: pre-wrap; word-break: break-all; line-height: 1.6; }
  .happened details.happened-event > summary { cursor: pointer; list-style: none; }
  .happened details.happened-event > summary::-webkit-details-marker { display: none; }
  .happened .happened-type { color: var(--color-secondary); }
  .happened details.happened-event > summary:hover .happened-type { text-decoration: underline; }
  .happened details.happened-event[open] > summary .happened-type { font-weight: 700; }
  .happened pre.happened-body { margin: 4px 0 6px; padding: 8px 10px; background: #fff; border: 1px solid #eee; border-radius: 4px; max-height: 18rem; overflow: auto; white-space: pre-wrap; font-size: var(--text-xs); }
  .happened .happened-branch, .happened .happened-subject { color: #888; }
  .happened .happened-subscribers { font: var(--text-xs) var(--font-sans); color: #888; margin: 0 0 4px; }
  .happened .happened-subscribers a { color: var(--color-secondary); }
  .happened .happened-heading { font: 700 var(--text-xs) var(--font-sans); color: #666; margin-top: 8px; }
  .happened .happened-none, .happened .happened-note { font: var(--text-xs) var(--font-sans); color: #666; margin-top: 4px; }
  .happened .happened-note a, .happened a.happened-type { color: var(--color-secondary); }
`;

/** Whether an event type is a timer request, behind any bus namespace. */
const isTimerRequest = (type) => type === 'platform.timer.requested' || type.endsWith('.platform.timer.requested');

/**
 * Where events lead, from the contract set: the subscribers to each type —
 * the state machines subscribed to it, each with the logic it ran, or for a
 * timer request or cancellation, the timer service — and what each request
 * ran.
 *
 * @param {object[]} docs - From `extract(contracts, 'docs')`
 * @param {{ scope: string, routes: Map<string, object> }} where - The mock's folder, which the
 *   explorer's pages are beside, and the mock's routes
 */
export function trailFor(docs, { scope, routes }) {
  const ran = whatRanFor(docs, { scope, routes });
  const timerService = [{ label: 'the timer service' }];
  return {
    subscribersOf: (type) => {
      const machines = ran.forEvent(type);
      return machines.length ? machines : (/(^|\.)platform\.timer\.(requested|cancelled)$/.test(type) ? timerService : []);
    },
    forRequest: (request) => ran.forRequest(request),
  };
}

/**
 * The events among `events` caused, directly or down a chain, by one of
 * `ids`, in their order. Events logged in the same millisecond may come in
 * any order, a reaction before its cause, so this goes round until nothing
 * more joins.
 *
 * @param {Iterable<string>} ids - Event ids already known
 * @param {object[]} events
 * @returns {object[]}
 */
export function followedFrom(ids, events) {
  const known = new Set(ids);
  const found = [];
  let grew = true;
  while (grew) {
    grew = false;
    for (const event of events) {
      if (known.has(event.id) || !known.has(event.causationid)) continue;
      known.add(event.id);
      found.push(event);
      grew = true;
    }
  }
  return events.filter((event) => found.includes(event));
}

/**
 * Events, each nested under the one that caused it (its `causationid`), a
 * line each, opening to the event as it was published and the machines
 * subscribed to it.
 *
 * @param {object[]} events - Oldest first
 * @param {{ trail: ReturnType<typeof trailFor>, shown?: string, newestFirst?: boolean }} where - Where
 *   events lead; the id of an event already shown in full above, as the
 *   response to publishing it; and whether the latest comes first, as in a
 *   log, rather than in the order they happened
 * @returns {HTMLElement[]}
 */
export const eventLines = (events, { trail, shown, newestFirst = false }) => {
  const ids = new Set(events.map((event) => event.id));
  const childrenOf = new Map();
  for (const event of events) {
    const parent = ids.has(event.causationid) ? event.causationid : null;
    if (!childrenOf.has(parent)) childrenOf.set(parent, []);
    childrenOf.get(parent).push(event);
  }
  const lines = [];
  // Each event opens to itself, as the mock published it, and names its subscribers.
  const line = (event, depth) => {
    const above = event.id === shown;
    const row = el(above ? 'div' : 'details', '', 'happened-event');
    row.dataset.event = event.id;
    row.style.paddingLeft = `${depth * 16}px`;
    const summary = el(above ? 'span' : 'summary');
    // Shown above, it doesn't open, so it isn't colored as though it would.
    summary.append(el('span', depth ? '└ ' : '', 'happened-branch'), el('span', event.type, above ? '' : 'happened-type'),
      el('span', above ? '  the event sent, shown above' : event.subject ? `  ${event.subject}` : '', 'happened-subject'));
    row.append(summary);
    if (!above) row.append(el('pre', JSON.stringify(event, null, 2), 'happened-body'));
    const subscribers = trail.subscribersOf(event.type);
    const listed = el('div', `Received by: ${subscribers.length ? '' : 'none'}`, 'happened-subscribers');
    // A state machine's subscription opens to the logic it ran.
    subscribers.forEach((subscriber, i) => {
      if (subscriber.logic) { listed.append(subscriber.logic); return; }
      if (i) listed.append(', ');
      listed.append(subscriber.label);
    });
    // Folded, an event is its one line; its subscribers open with it. Shown
    // above, it doesn't fold, so they follow it.
    if (above) {
      listed.style.paddingLeft = `${depth * 16 + (depth ? 16 : 0)}px`;
      lines.push(row, listed);
    } else {
      row.append(listed);
      lines.push(row);
    }
  };
  const walk = (parent, depth) => {
    const children = childrenOf.get(parent) ?? [];
    for (const event of depth === 0 && newestFirst ? [...children].reverse() : children) {
      line(event, depth);
      walk(event.id, depth + 1);
    }
  };
  walk(null, 0);
  return lines;
};

/**
 * The timers asked for among `events` that are still waiting: each timer's
 * latest request, unless its callback or a cancellation came after it.
 *
 * @param {object[]} events - Oldest first
 * @returns {object[]} The requests, as `platform.timer.requested` events
 */
export const waitingTimers = (events) => {
  const waiting = new Map();
  for (const event of events) {
    const timerId = event.data?.timerId;
    if (!timerId) continue;
    if (isTimerRequest(event.type)) waiting.set(timerId, event);
    else if (event.type.endsWith('platform.timer.cancelled') || event.type === waiting.get(timerId)?.data?.callback?.event) {
      waiting.delete(timerId);
    }
  }
  return [...waiting.values()];
};

