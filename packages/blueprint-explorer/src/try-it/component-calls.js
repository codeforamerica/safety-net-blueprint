/**
 * The calls a story's component makes, for the run of its workflow: a step
 * the component makes (the actor it plays, first in the step's `x-actors`)
 * waits for the component's call to that step's operation, and the runner
 * checks what it got back (startScenario's `actors`).
 */

import { matchPath } from '@codeforamerica/blueprint-mock-server/routes';

/** Whether a call is to an operation: its method, and its path against the operation's. */
const isCallTo = (operation, { method, url }) => method === operation.method && matchPath(operation.path, new URL(url, 'http://x').pathname) !== null;

/** A body as JSON when it is, else its text, and null when there is none. */
function bodyOf(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

/**
 * Watch the calls a component makes, to hand each to the step waiting for it.
 *
 * @returns {{ fetch: (fetch: Function) => Function, forget: () => void, waitFor: (operation: { method: string, path: string }) => Promise<{ request: object, response: object }> }}
 *   fetch: wraps the fetch the component's clients send with, so each call is
 *   seen; waitFor: the next call to an operation, not yet taken, once it's made
 */
export function componentCalls() {
  const made = [];
  const waiting = [];
  const seen = (call) => {
    const at = waiting.findIndex(({ operation }) => isCallTo(operation, call.request));
    if (at === -1) made.push(call);
    else waiting.splice(at, 1)[0].take(call);
  };
  return {
    fetch: (fetch) => async (request) => {
      const sent = request.clone();
      const response = await fetch(request);
      // A stream of events never ends, and is never a step's call.
      if (response.headers.get('content-type')?.startsWith('text/event-stream')) return response;
      // Read on the side, so the component has its answer at once.
      const answer = response.clone();
      Promise.all([sent.text(), answer.text()]).then(([body, answered]) => seen({
        request: { method: sent.method, url: new URL(sent.url).pathname + new URL(sent.url).search, headers: Object.fromEntries(sent.headers), body: bodyOf(body) },
        response: { status: answer.status, statusText: answer.statusText, headers: Object.fromEntries(answer.headers), body: bodyOf(answered) },
      }));
      return response;
    },
    /** Forget the calls not yet taken, and stop waiting, as a run started over does. */
    forget: () => { made.length = 0; waiting.length = 0; },
    waitFor: (operation) => new Promise((take) => {
      const at = made.findIndex((call) => isCallTo(operation, call.request));
      if (at === -1) waiting.push({ operation, take });
      else take(made.splice(at, 1)[0]);
    }),
  };
}
