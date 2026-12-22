/**
 * The scheduler for a page that runs a mock of its own. A state machine asks
 * for a timer by publishing platform.timer.requested, and whatever provides
 * scheduling answers it (platform-timers-asyncapi.yaml); the mock leaves that
 * to someone else, so the page does it, as a deployment's own scheduler would.
 *
 * It hears the platform's events on streamEvents, as Server-Sent Events, read
 * with eventsource-parser; keeps each timer requested and not yet cancelled or
 * fired (waitingTimers); and when one is due, publishes the callback event the
 * request names through publishEvent, as defs/events.yaml says a scheduler
 * does: about the same subject, caused by the request (causationid), with the
 * timer's id in its data.
 */

import { createParser } from 'eventsource-parser';
import { waitingTimers } from './event-trail.js';
import { ORIGIN } from './start-mock.js';

/**
 * An ISO 8601 duration in milliseconds: days, hours, minutes and seconds.
 *
 * @param {string} duration - e.g. PT30S, PT1M, P1D
 * @returns {number|null}
 */
export function durationMs(duration) {
  const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(String(duration ?? ''));
  if (!match || match[0] === 'P' || match[0] === 'PT') return null;
  const [, d = 0, h = 0, m = 0, sec = 0] = match;
  return (((Number(d) * 24 + Number(h)) * 60 + Number(m)) * 60 + Number(sec)) * 1000;
}

/**
 * When a waiting timer is due: its fireAt, or its fireAfter from when it was asked for.
 *
 * @param {object} request - A platform.timer.requested event
 * @returns {number|null} Milliseconds since the epoch
 */
export function dueAt(request) {
  const { fireAt, fireAfter } = request.data ?? {};
  if (fireAt) return Date.parse(fireAt);
  const after = durationMs(fireAfter);
  return after === null || !request.time ? null : Date.parse(request.time) + after;
}

/**
 * The callback event a timer request names, as the scheduler publishes it when it's due.
 *
 * @param {object} request - A platform.timer.requested event
 * @returns {object|null} A CloudEvents envelope for publishEvent, or null when it names none
 */
export function callbackOf(request) {
  const { timerId, callback } = request.data ?? {};
  if (!callback?.event) return null;
  return {
    specversion: '1.0',
    type: callback.event,
    source: '/scheduler',
    ...(request.subject && { subject: request.subject }),
    ...(request.traceparent && { traceparent: request.traceparent }),
    causationid: request.id,
    data: { ...(callback.data && typeof callback.data === 'object' ? callback.data : {}), timerId },
  };
}

/**
 * Run the scheduler against a page's mock until stopped.
 *
 * @param {{ fetch: (request: Request) => Promise<Response>, operations: Map<string, { method: string, path: string }> }} options -
 *   fetch: to the page's mock; operations: by operationId (operationIndex),
 *   for listEvents, streamEvents and publishEvent
 * @returns {() => void} Stops it: no more timers fire
 */
export function runScheduler({ fetch, operations }) {
  const list = operations.get('listEvents');
  const stream = operations.get('streamEvents');
  const publish = operations.get('publishEvent');
  if (!list || !stream || !publish) return () => {};
  const abort = new AbortController();
  const heard = new Map();
  const scheduled = new Map();

  // Each waiting timer set to fire when it's due; one no longer waiting, not.
  const schedule = () => {
    const waiting = waitingTimers([...heard.values()].sort((a, b) => String(a.time).localeCompare(String(b.time))));
    const still = new Set(waiting.map((request) => request.data.timerId));
    for (const [timerId, handle] of scheduled) {
      if (!still.has(timerId)) { clearTimeout(handle); scheduled.delete(timerId); }
    }
    for (const request of waiting) {
      const { timerId } = request.data;
      const due = dueAt(request);
      const callback = callbackOf(request);
      if (scheduled.has(timerId) || due === null || !callback) continue;
      scheduled.set(timerId, setTimeout(() => {
        scheduled.delete(timerId);
        if (abort.signal.aborted) return;
        fetch(new Request(`${ORIGIN}${publish.path}`, {
          method: publish.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(callback),
        })).catch(() => {});
      }, Math.max(0, due - Date.now())));
    }
  };
  const hear = (event) => {
    if (!event?.id || heard.has(event.id)) return;
    heard.set(event.id, event);
    schedule();
  };

  (async () => {
    try {
      // What was asked for before the stream opened, then everything after.
      const before = await fetch(new Request(`${ORIGIN}${list.path}?limit=1000`, { signal: abort.signal }));
      for (const event of (before.ok ? (await before.json()).items : []) ?? []) hear(event);
      const response = await fetch(new Request(`${ORIGIN}${stream.path}`, { headers: { accept: 'text/event-stream' }, signal: abort.signal }));
      if (!response.ok || !response.body) return;
      const parser = createParser({ onEvent: ({ data }) => { try { hear(JSON.parse(data)); } catch { /* not an event */ } } });
      const decoder = new TextDecoder();
      for await (const chunk of response.body) parser.feed(decoder.decode(chunk, { stream: true }));
    } catch { /* stopped, or the mock was replaced */ }
  })();

  return () => {
    abort.abort();
    for (const handle of scheduled.values()) clearTimeout(handle);
    scheduled.clear();
  };
}
