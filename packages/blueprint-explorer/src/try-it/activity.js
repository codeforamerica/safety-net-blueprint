/**
 * What was sent to the mock in this browser tab, for the control panel's
 * activity log: each request sent, with its response and the events it set
 * off; each event a component on the page fired (logFired); each thing a
 * story's play did with one (logPlayed); and each error one reported
 * (logError). The events
 * themselves are the mock's own, read from its event log; a request keeps
 * only the trace they carry (loggedFetch).
 *
 * Kept for the tab, as the records are (records.js), and forgotten on a
 * reload by the same name (lib/control-panel.js). Clear empties it, and hides
 * the events from before it.
 */

/**
 * Where a log is kept: the mock's folder, and for a page that runs a mock of
 * its own, such as the playground, that page's name, so its log is its own.
 */
const keyFor = ({ scope, log }) => `blueprint-mock-activity:${scope}${log ? ` ${log}` : ''}`;

/** How many requests are kept: the oldest go first. */
const KEPT = 200;

/**
 * The tab's activity: the requests sent, oldest first, and when it was last
 * cleared, before which no event is shown.
 *
 * @param {{ scope: string, log?: string }} where
 * @returns {{ requests: object[], errors: object[], fired: object[], played: object[], clearedAt: string|null }}
 */
export function activityOf(where) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keyFor(where)) ?? 'null');
    if (saved && Array.isArray(saved.requests)) return { errors: [], fired: [], played: [], ...saved };
  } catch { /* nothing kept */ }
  return { requests: [], errors: [], fired: [], played: [], clearedAt: null };
}

const keep = (where, activity) => {
  try { sessionStorage.setItem(keyFor(where), JSON.stringify(activity)); } catch { /* this page only */ }
};

/**
 * Log a request Try it sent.
 *
 * @param {{ scope: string, log?: string }} where
 * @param {{ time: string, method: string, path: string, body?: string, status: number|null, ok: boolean, ms?: number,
 *   shown?: string, error?: string, traceparent?: string, eventId?: string }} request - When it was sent; the
 *   request; its response, or why there was none; the trace its events carry; and the event it published, if any
 */
export function logRequest(where, request) {
  const activity = activityOf(where);
  activity.requests = [...activity.requests, request].slice(-KEPT);
  keep(where, activity);
}

/**
 * Log an event a component on the page fired, as Storybook's Actions panel
 * does: which component, the event, and its detail.
 *
 * @param {{ scope: string, log?: string }} where
 * @param {{ time: string, component: string, type: string, detail: string }} fired
 */
export function logFired(where, fired) {
  const activity = activityOf(where);
  activity.fired = [...(activity.fired ?? []), fired].slice(-KEPT);
  keep(where, activity);
}

/**
 * Log what a story's play did with its component, as a person would: which
 * story, and what, in words.
 *
 * @param {{ scope: string, log?: string }} where
 * @param {{ time: string, story: string, action: string }} played
 */
export function logPlayed(where, played) {
  const activity = activityOf(where);
  activity.played = [...(activity.played ?? []), played].slice(-KEPT);
  keep(where, activity);
}

/**
 * Log an error a component reported (`blueprint-error`): what it told the
 * person, and what went wrong.
 *
 * @param {{ scope: string, log?: string }} where
 * @param {{ time: string, message: string, cause: string }} error
 */
export function logError(where, error) {
  const activity = activityOf(where);
  activity.errors = [...activity.errors, error].slice(-KEPT);
  keep(where, activity);
}

/**
 * What went wrong, in words: an Error's message, and what caused it, as far
 * down as it goes; anything else as JSON.
 *
 * @param {unknown} cause
 * @returns {string}
 */
export function causeText(cause) {
  if (cause instanceof Error) return [cause.message, ...(cause.cause === undefined ? [] : [causeText(cause.cause)])].join('\n');
  if (typeof cause === 'string') return cause;
  try { return JSON.stringify(cause, null, 2); } catch { return String(cause); }
}

/** A new W3C trace context: a trace of the request's own, as a client starts one. */
const newTrace = () => {
  const hex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
  return `00-${hex(16)}-${hex(8)}-01`;
};

/**
 * A fetch that logs what it sends, for every page that sends to the mock: Try
 * it, the playground and Scenarios. Each request goes with a `traceparent`
 * of its own, unless it has one, and the mock puts it on every event the
 * request causes, down the chain, so Activity finds them by it.
 *
 * @param {(request: Request) => Promise<Response>} fetch - The mock's
 * @param {{ scope: string, log?: string }} where
 * @param {{ logs?: (request: Request) => boolean, logged?: (entry: object) => void }} [options] - Which
 *   requests to log, all by default, though one that fails is logged
 *   whatever it is; and what to do once one is, such as showing it
 * @returns {(request: Request) => Promise<Response>}
 */
export function loggedFetch(fetch, where, { logs = () => true, logged = () => {} } = {}) {
  return async (request) => {
    // One it doesn't log is still logged when it fails, which someone looking
    // into it needs to see; it goes as it was, with no trace of its own.
    const always = logs(request);
    const headers = new Headers(request.headers);
    if (always && !headers.has('traceparent')) headers.set('traceparent', newTrace());
    const sent = always ? new Request(request, { headers }) : request;
    const { pathname, search } = new URL(sent.url);
    const type = headers.get('content-type') ?? '';
    // What was sent, as text; a form with files isn't shown.
    const body = sent.body === null ? undefined : type.startsWith('multipart/') ? '(a form with files)' : await sent.clone().text();
    const entry = { time: new Date().toISOString(), method: sent.method, path: `${pathname}${search}`, body, traceparent: headers.get('traceparent') ?? undefined };
    const started = performance.now();
    try {
      const response = await fetch(sent);
      if (!always && response.ok) return response;
      const ms = Math.round(performance.now() - started);
      // A stream doesn't end, so what it sends isn't kept.
      const streaming = (response.headers.get('content-type') ?? '').includes('text/event-stream');
      let shown = streaming ? '(a stream of events)' : await response.clone().text();
      let returned = null;
      try { returned = JSON.parse(shown); shown = JSON.stringify(returned, null, 2); } catch { /* not JSON */ }
      // A request that publishes an event answers with it: the event is the
      // request's, whatever trace it carries.
      const eventId = returned?.specversion && returned.id ? returned.id : undefined;
      logRequest(where, { ...entry, status: response.status, ok: response.ok, ms, shown, eventId });
      logged(entry);
      return response;
    } catch (error) {
      logRequest(where, { ...entry, status: null, ok: false, error: error.message });
      logged(entry);
      throw error;
    }
  };
}

/** Empty the log: its requests and errors, and the events from before now. */
export function clearActivity(where) {
  keep(where, { requests: [], errors: [], fired: [], played: [], clearedAt: new Date().toISOString() });
}
