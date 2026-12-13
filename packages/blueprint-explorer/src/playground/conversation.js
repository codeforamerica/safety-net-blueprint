/**
 * The playground's conversation moment: two people talk or type, and the
 * conversation is kept as a transcript.
 *
 * Spoken, it runs as an app would: it creates a transcription session under
 * the site's spoken profile and starts it, and the session's adapter, as the
 * site's routing has it (Whisper, in the harness), hears what the person
 * picked (as-microphone.js) and publishes the lines. Typed, there's no
 * session and no service: it creates a transcript under the typed profile
 * and adds each message itself, as a chat app does.
 *
 * Pause and Resume, the contracts' own commands, take the conversation off
 * the record and back on it. What the page says about each state is the contracts' own
 * description of it.
 *
 * The profile the conversation runs under is shown, and its quiet-time
 * limit can be changed before starting, through the profiles API, as an
 * administrator would.
 *
 * The page reads what happened through the same API an app would, polling
 * the transcript's entries and the session's events, and every request it
 * sends is logged for the Activity pane (activity.js). It also plays the
 * timer service, which the mock leaves to someone else: a timer the
 * conversation asks for fires when it's due (timerService).
 */

import { answerMicrophone } from './as-microphone.js';
import { loggedFetch } from '../try-it/activity.js';
import { mockChanged } from '../try-it/control-panel.js';
import { waitingTimers } from '../try-it/event-trail.js';
import { POINTER, unlinkHiddenIn } from '../lib/hidden-sections.js';

const ORIGIN = 'http://mock.invalid';
const CALLER = 'playground-staff';
/** The client a transcript says produced it: this page. */
const CLIENT = 'blueprint-playground/1.0.0';
const EVENT = 'communication.transcription_session.';

/** The quiet-time limits a person can pick, as ISO 8601 durations. */
const LIMITS = [['PT30S', '30 seconds'], ['PT1M', '1 minute'], ['PT5M', '5 minutes'], ['PT30M', '30 minutes']];

/** A state's id as words: `connected` → Connected, `idle_check` → Idle check. */
export const stateName = (id) => {
  const words = String(id).replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * An ISO 8601 duration in milliseconds: days, hours, minutes and seconds.
 *
 * @param {string} duration - e.g. PT30S, PT1M, P1D
 * @returns {number|null}
 */
export function durationMs(duration) {
  const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(String(duration ?? ''));
  if (!match || match[0] === 'P' || match[0] === 'PT') return null;
  const [, d = 0, h = 0, m = 0, sec = 0] = match.map((part) => (part === undefined ? undefined : part));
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
 * What a designer should notice, by mode, in the order they'd run into it:
 * what it is, when you'd see it, and how to try it. In terms of the
 * capability, never of a domain.
 */
export const NOTICES = {
  spoken: [
    {
      what: 'Lines arrive a moment after they\'re said',
      when: 'Always: the audio goes to the service, which sends text back. A line appears once the service has heard enough of it.',
      how: 'Say one short sentence and notice the pause before it appears.',
    },
    {
      what: 'A line can change while it\'s still being heard',
      when: 'While someone is talking, the newest line is grey: the service is still working out what was said, and its words can change until the line is finished.',
      how: 'Say a long sentence slowly, and watch the grey line as you go.',
    },
    {
      what: 'Off the record, nothing is heard or kept',
      when: 'From Pause until Resume. The connection to the service is closed, so no audio leaves the browser, and the transcript marks the stretch.',
      how: 'Pause mid-sentence, keep talking, then Resume.',
    },
    {
      what: 'A quiet conversation closes itself',
      when: 'When nothing is said for the profile\'s quiet-time limit, the transcript closes, and the session with it.',
      how: 'Set the profile to close after 30 seconds, start, and say nothing.',
    },
  ],
  typed: [
    {
      what: 'A typed message already knows who said it',
      when: 'Each message is kept as sent, with its sender, at once. There\'s no service working out the words or the speaker.',
      how: 'Send a message from each side and compare it with a spoken line.',
    },
    {
      what: 'Off the record, nothing is kept',
      when: 'From Pause until Resume. A message sent in between is refused, and the transcript marks the stretch.',
      how: 'Pause, send a message, then Resume.',
    },
    {
      what: 'A quiet conversation closes itself',
      when: 'When nothing is sent for the profile\'s quiet-time limit, the transcript closes.',
      how: 'Set the profile to close after 30 seconds, start, and send nothing.',
    },
  ],
};

/**
 * The transcript as the page shows it: its entries in order, each as a row,
 * and the line still being heard after them.
 *
 * @param {object[]} entries - The transcript's entries (line, gap, pause)
 * @param {{ text: string, speaker?: string }|null} inProgress - The newest line_updated not yet finished
 * @returns {{ kind: 'line'|'gap'|'pause'|'heard', time?: string, speaker?: string, text: string }[]}
 */
export function transcriptRows(entries, inProgress = null) {
  const rows = [...entries]
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
    .map((entry) => {
      if (entry.kind === 'pause') return { kind: 'pause', time: entry.startedAt, text: 'Off the record: nothing was heard or kept' };
      if (entry.kind === 'gap') return { kind: 'gap', time: entry.startedAt, text: 'Not captured: the connection wasn\'t open' };
      return { kind: 'line', time: entry.startedAt, speaker: entry.speaker, text: entry.text ?? '' };
    });
  if (inProgress?.text) rows.push({ kind: 'heard', speaker: inProgress.speaker, text: inProgress.text });
  return rows;
}

/**
 * The newest line still being heard: the latest line_updated whose key has
 * no line_finished yet.
 *
 * @param {object[]} events - The session's line_updated and line_finished events
 * @returns {{ text: string, speaker?: string }|null}
 */
export function lineInProgress(events) {
  const finished = new Set(events.filter((e) => e.type === `${EVENT}line_finished`).map((e) => e.data?.key));
  const updates = events
    .filter((e) => e.type === `${EVENT}line_updated` && !finished.has(e.data?.key))
    .sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const latest = updates.at(-1);
  return latest ? { text: latest.data?.text ?? '', speaker: latest.data?.speaker } : null;
}

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

/**
 * Mount the conversation moment.
 *
 * @param {HTMLElement} root
 * @param {{ mock: () => object, where: { scope: string }, spoken?: string, typed?: string,
 *   operations: Record<string, { method: string, path: string }>, speakers: string[],
 *   states: { session: Record<string, string>, transcript: Record<string, string> },
 *   scenarios: { spoken?: { href: string, title: string }[], typed?: { href: string, title: string }[] } }} options -
 *   The page's mock; where Activity keeps what was sent; the profiles for
 *   spoken and typed conversations (either may be missing); where each
 *   operation it calls is served and who can say a line, from the contracts;
 *   each state's description from the contracts; and the scenarios that show
 *   each step by step
 */
export function mountConversation(root, { mock, where, spoken, typed, operations, speakers = [], states, scenarios = {}, services = [], choices = { providers: [], languages: [] }, sample = null, reachable = [], labels = { session: {}, transcript: {}, speakers: {} } }) {
  /** An operation's path, with its path parameters filled in, in order. */
  const pathOf = (operationId, ...values) => {
    let i = 0;
    return operations[operationId].path.replace(/\{[^}]+\}/g, () => encodeURIComponent(values[i++]));
  };
  const modes = [spoken && 'spoken', typed && 'typed'].filter(Boolean);
  let mode = modes[0];
  // What's heard: a recording (the site's sample, or the person's own file),
  // the room (the microphone), or a call (the microphone and a call's tab).
  // A recording of the sample first, when the site has one: nothing to pick to try it.
  let audio = sample ? 'recording' : 'microphone';
  let ownFile = !sample;
  let file = null;
  let sampled = null;
  let session = null;
  let transcriptId = null;
  let polling = null;
  // Leaving the page ends the conversation, so while one is going the
  // browser asks first: Back, a link, a reload or closing the tab.
  addEventListener('beforeunload', (event) => { if (polling) event.preventDefault(); });

  answerMicrophone(() => (audio === 'microphone' ? { microphone: true }
    : audio === 'call' ? { call: true }
    : !ownFile ? (sampled ? { recording: sampled } : null)
      : file ? { recording: file } : null));

  /** The sample conversation, loaded the first time it's picked (playground/build.js writes sample.js). */
  const loadSample = async () => {
    if (sampled) return;
    if (!globalThis.BlueprintPlaygroundSample) {
      await new Promise((resolve, reject) => document.head.append(Object.assign(document.createElement('script'), { src: sample, onload: resolve, onerror: reject })));
    }
    sampled = await (await fetch(globalThis.BlueprintPlaygroundSample)).blob();
  };

  // Requests to the page's mock, logged for Activity, but not the page
  // reading what happened, as an app does over and over.
  const logged = loggedFetch((request) => mock().fetch(request), where, {
    logs: (request) => request.method !== 'GET',
    logged: () => mockChanged(),
  });

  /** A request to the page's mock. */
  const send = async (method, path, body, headers = {}) => {
    const response = await logged(new Request(ORIGIN + path, {
      method,
      headers: { 'X-Caller-Id': CALLER, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }));
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: response.status, ok: response.ok, body: json };
  };

  /**
   * The timer service, for the timers this page's mock asks for: each one
   * fires when it's due, through the mock's own stub for it, as Activity's
   * Fire does (control-panel.js).
   */
  const scheduled = new Map();
  const timerService = async () => {
    const events = (await send('GET', `${pathOf('listEvents')}?limit=1000`)).body?.items ?? [];
    const waiting = waitingTimers([...events].sort((a, b) => String(a.time).localeCompare(String(b.time))));
    const still = new Set(waiting.map((request) => request.data.timerId));
    for (const [timerId, handle] of scheduled) {
      if (!still.has(timerId)) { clearTimeout(handle); scheduled.delete(timerId); }
    }
    for (const request of waiting) {
      const { timerId } = request.data;
      const due = dueAt(request);
      if (scheduled.has(timerId) || due === null) continue;
      scheduled.set(timerId, setTimeout(async () => {
        scheduled.delete(timerId);
        await send('POST', '/mock/stubs/events', { on: request.type, match: { 'data.timerId': timerId } });
        refresh();
      }, Math.max(0, due - Date.now())));
    }
  };

  const tabs = el('div', '', 'pg-modes');
  const setup = el('div', '', 'pg-setup');
  const controls = el('div', '', 'pg-controls');
  const status = el('p', '', 'pg-status');
  const profile = el('div', '', 'pg-profile');
  const transcript = el('ol', '', 'pg-transcript');
  const compose = el('div', '', 'pg-compose');
  const notices = el('aside', '', 'pg-notices');
  const conversation = el('div', '', 'pg-conversation');
  conversation.append(tabs, profile, setup, controls, status, transcript, compose);
  root.append(conversation, notices);

  // What each action is called, from the set's annotations, or its id in words.
  const actionLabel = (id) => (mode === 'spoken' ? labels.session : labels.transcript)[id] ?? stateName(id);
  const speakerLabel = (value) => labels.speakers?.[value] ?? stateName(value);
  const start = Object.assign(el('button'), { type: 'button' });
  const record = Object.assign(el('button'), { type: 'button' });
  const stop = Object.assign(el('button'), { type: 'button' });
  controls.append(start, record, stop);
  let offTheRecord = false;
  // Each profile's service, as last read, by mode.
  const providers = {};

  /**
   * A create's body: the contracts' example, under this conversation's
   * profile, from this page, starting now. A profile with no service takes no
   * model, and a new conversation carries on no transcript.
   */
  const bodyFor = (operationId, profileId, startedAt) => {
    const { model, ...rest } = operations[operationId].start ?? {};
    delete rest.transcriptId;
    const withModel = model !== undefined && providers[mode] !== 'none';
    return { ...rest, ...(withModel ? { model } : {}), profileId, client: CLIENT, startedAt };
  };

  const say = (text, name = null) => {
    status.replaceChildren();
    if (name) status.append(el('strong', `${name}: `));
    status.append(text);
  };
  const showControls = (running) => {
    start.hidden = running;
    record.hidden = !running;
    stop.hidden = !running;
    for (const tab of tabs.querySelectorAll('button')) tab.disabled = running;
    for (const input of setup.querySelectorAll('input, button')) input.disabled = running;
    for (const input of profile.querySelectorAll('select')) input.disabled = running;
    for (const input of compose.querySelectorAll('input, button')) input.disabled = !running;
    start.textContent = actionLabel('start');
    record.textContent = actionLabel(offTheRecord ? 'resume' : 'pause');
    stop.textContent = actionLabel(mode === 'spoken' ? 'stop' : 'close');
  };

  const drawTabs = () => {
    tabs.replaceChildren();
    if (modes.length < 2) return;
    for (const each of modes) {
      const tab = Object.assign(el('button', each === 'spoken' ? 'Spoken' : 'Typed'), { type: 'button' });
      tab.setAttribute('aria-pressed', String(each === mode));
      // Another way to converse starts a new conversation: the last one's transcript goes.
      tab.onclick = () => {
        if (each === mode) return;
        mode = each;
        session = null;
        transcriptId = null;
        transcript.replaceChildren();
        draw();
      };
      tabs.append(tab);
    }
  };

  /** A service's name, from its registry description up to the first comma or full stop: Amazon Transcribe streaming. */
  const serviceName = (name) => {
    const description = services.find((service) => service.name === name)?.description ?? '';
    return description.split(/[,.](?:\s|$)/)[0].trim() || stateName(name);
  };

  /**
   * The profile the conversation runs under: its service, its languages and
   * its quiet-time limit, each changeable through the profiles API, as an
   * administrator would. A service this page's environment can't reach gets
   * a note saying so.
   */
  const drawProfile = async () => {
    const id = mode === 'spoken' ? spoken : typed;
    profile.replaceChildren();
    const found = await send('GET', pathOf('getTranscriptionProfile', id));
    if (!found.ok) return;
    const { provider, languages = [], idleTimeout } = found.body;
    providers[mode] = provider;
    const change = async (patch) => {
      const changed = await send('PATCH', pathOf('updateTranscriptionProfile', id), patch);
      if (!changed.ok) say(`Couldn't change the profile: ${changed.body?.message ?? changed.status}`);
      drawProfile();
    };
    const choose = (label, options, current, onPick) => {
      const pick = el('select');
      pick.setAttribute('aria-label', label);
      const known = options.some(([value]) => value === current);
      for (const [value, text] of known ? options : [...options, [current, current]]) {
        pick.append(Object.assign(el('option', text), { value, selected: value === current }));
      }
      pick.onchange = () => onPick(pick.value);
      return pick;
    };

    const box = el('div', '', 'pg-profile-box');
    const head = el('div', '', 'pg-profile-head');
    head.append(el('strong', 'Profile'));
    const rows = el('div', '', 'pg-profile-rows');
    const row = (label, ...value) => {
      const cell = el('span');
      cell.append(...value);
      rows.append(el('span', label, 'pg-profile-label'), cell);
    };
    if (mode === 'spoken') {
      // What the set's profiles use, as examples of what a profile can say.
      const offered = [...new Set([...choices.providers, provider])].map((each) => [each, serviceName(each)]);
      row('Service', choose('Transcription service', offered, provider, (value) => change({ provider: value })));
      const spoken = [...new Set([...choices.languages, languages[0]].filter(Boolean))].map((tag) => [tag, languageName(tag)]);
      row('Language', choose('Language', spoken, languages[0] ?? '', (value) => change({ languages: [value] })));
    } else {
      row('Service', 'None: each message is kept as typed');
    }
    row('Closes after', choose('Quiet-time limit', LIMITS, idleTimeout, (value) => change({ idleTimeout: value })), ' with nothing said');

    const notes = [];
    // What this page's environment reaches, from its routing (playground/build.js).
    const reached = reachable.map(serviceName).join(' or ');
    if (mode === 'spoken' && reachable.length && !reachable.includes(provider)) {
      notes.push(`This page can only reach ${reached}, so a session under this service fails to connect.`);
    }
    box.append(head, rows, ...notes.map((note) => el('p', note, 'pg-profile-note')));
    profile.append(box);
  };

  /** A language tag in words, as the browser names it: en-US → American English. */
  const languageName = (tag) => {
    try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag; } catch { return tag; }
  };

  /** What's heard, by situation: a recording, in the room, or on a call, each with what it uses beside it. */
  const drawSetup = () => {
    setup.replaceChildren();
    if (mode !== 'spoken') return;
    const grid = el('div', '', 'pg-audio');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', 'Audio');
    const picker = Object.assign(el('input'), { type: 'file', accept: 'audio/*', hidden: true });
    picker.onchange = () => { file = picker.files?.[0] ?? null; if (file) { ownFile = true; audio = 'recording'; } drawSetup(); };
    const link = (text, onclick) => Object.assign(el('a', text), { href: '#', onclick: (event) => { event.preventDefault(); onclick(); } });
    const choose = (text) => Object.assign(el('button', text, 'pg-choose'), { type: 'button', onclick: () => picker.click() });

    const recording = el('span', '', 'pg-uses');
    if (ownFile && file) recording.append(el('span', file.name, 'pg-chosen'), choose('Change'));
    else if (ownFile) recording.append(choose('Choose a file…'));
    else recording.append('A sample conversation');
    if (sample) {
      recording.append(' · ', ownFile ? link('Use the sample', () => { ownFile = false; audio = 'recording'; drawSetup(); })
        : link('Use your own file', () => picker.click()));
    }
    const situations = [
      ['recording', 'A recording', [recording]],
      ['microphone', 'In the room', ['Your microphone']],
      ['call', 'On a call', ['Your microphone and the call\'s tab']],
    ];
    situations.forEach(([value, label, uses], i) => {
      grid.append(el('span', i === 0 ? 'Audio' : '', 'pg-audio-legend'));
      const input = Object.assign(el('input'), { type: 'radio', name: 'pg-audio', value, checked: audio === value });
      input.onchange = () => { audio = value; drawSetup(); };
      const choice = el('label');
      choice.append(input, ` ${label}`);
      const beside = el('span', '', 'pg-uses');
      beside.append(...uses);
      grid.append(choice, beside);
    });
    setup.append(grid, picker);
  };

  const refused = el('p', '', 'pg-refused');
  const drawCompose = () => {
    compose.replaceChildren();
    refused.textContent = '';
    if (mode !== 'typed') return;
    for (const speaker of speakers) {
      const label = speakerLabel(speaker);
      const form = el('form', '', 'pg-message');
      const input = Object.assign(el('input'), { type: 'text', placeholder: `${label}: type a message` });
      input.setAttribute('aria-label', `${label}'s message`);
      const sendButton = Object.assign(el('button', 'Send'), { type: 'submit' });
      form.append(el('span', label, 'pg-who'), input, sendButton);
      form.onsubmit = async (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text || !transcriptId) return;
        const at = new Date().toISOString();
        const added = await send('POST', pathOf('addTranscriptEntry', transcriptId),
          { kind: 'line', startedAt: at, endedAt: at, text, speaker }, { 'Idempotency-Key': crypto.randomUUID() });
        refused.textContent = added.ok ? '' : `Not kept: ${added.body?.message ?? `refused with ${added.status}`}`;
        if (added.ok) input.value = '';
        refresh();
      };
      compose.append(form);
    }
    compose.append(refused);
  };

  const drawNotices = () => {
    notices.replaceChildren(el('h2', 'Things to notice'));
    for (const notice of NOTICES[mode] ?? []) {
      const item = el('details', '', 'pg-notice');
      item.append(el('summary', notice.what));
      const when = el('p');
      when.append(el('strong', 'When you\'d see it: '), notice.when);
      const how = el('p');
      how.append(el('strong', 'How to try it: '), notice.how);
      item.append(when, how);
      notices.append(item);
    }
    const shown = scenarios[mode] ?? [];
    if (shown.length) {
      const more = el('p', '', 'pg-scenarios');
      more.setAttribute(POINTER, '');
      more.append('See it step by step: ');
      shown.forEach(({ href, title }, i) => {
        if (i) more.append(', ');
        more.append(Object.assign(el('a', title), { href }));
      });
      notices.append(more);
    }
    // Links into a section the site hides are shown as plain text.
    unlinkHiddenIn(notices, new URL('../', location.href).href);
  };

  const drawRows = (rows) => {
    transcript.replaceChildren(...rows.map((row) => {
      const item = el('li', '', `pg-row pg-${row.kind}`);
      if (row.time) item.append(el('time', new Date(row.time).toLocaleTimeString()));
      if (row.speaker) item.append(el('span', speakerLabel(row.speaker), 'pg-who'));
      item.append(el('span', row.text, 'pg-text'));
      if (row.kind === 'heard') item.append(el('em', 'still being heard, may change', 'pg-note'));
      return item;
    }));
    transcript.scrollTop = transcript.scrollHeight;
  };

  /** Read what happened, as an app would. */
  const refresh = async () => {
    if (!transcriptId) return;
    const [entries, current, events] = await Promise.all([
      send('GET', `${pathOf('listTranscriptEntries', transcriptId)}?limit=500`),
      session ? send('GET', pathOf('getTranscriptionSession', session)) : send('GET', pathOf('getTranscript', transcriptId)),
      session ? send('GET', `${pathOf('listEvents')}?subject=${session}&limit=500`) : Promise.resolve({ body: { items: [] } }),
    ]);
    drawRows(transcriptRows(entries.body?.items ?? [], lineInProgress(events.body?.items ?? [])));
    const state = current.body?.status;
    const said = (session ? states.session : states.transcript)[state];
    if (said) say(said, stateName(state));
    timerService();
    if (state === 'closed' || state === 'failed') finish();
  };

  const finish = () => {
    for (const handle of scheduled.values()) clearTimeout(handle);
    scheduled.clear();
    clearInterval(polling);
    polling = null;
    offTheRecord = false;
    record.disabled = false;
    stop.disabled = false;
    showControls(false);
    start.textContent = 'Start again';
  };

  start.onclick = async () => {
    start.disabled = true;
    offTheRecord = false;
    transcript.replaceChildren();
    const now = new Date().toISOString();
    try {
      if (mode === 'spoken') {
        if (audio === 'recording' && ownFile && !file) { say('Choose an audio file first.'); return; }
        if (audio === 'recording' && !ownFile) await loadSample();
        const created = await send('POST', pathOf('createTranscriptionSession'), bodyFor('createTranscriptionSession', spoken, now));
        if (!created.ok) { say(`Couldn't start: ${created.body?.message ?? created.status}`); return; }
        session = created.body.id;
        const started = await send('POST', pathOf('startTranscriptionSession', session), {});
        if (!started.ok) { say(`Couldn't start: ${started.body?.message ?? started.status}`); return; }
        transcriptId = started.body?.transcriptId ?? (await send('GET', pathOf('getTranscriptionSession', session))).body?.transcriptId;
      } else {
        session = null;
        const created = await send('POST', pathOf('createTranscript'), bodyFor('createTranscript', typed, now));
        if (!created.ok) { say(`Couldn't start: ${created.body?.message ?? created.status}`); return; }
        transcriptId = created.body.id;
      }
      showControls(true);
      polling = setInterval(refresh, 400);
      refresh();
    } finally {
      start.disabled = false;
    }
  };

  record.onclick = async () => {
    const action = offTheRecord ? 'resume' : 'pause';
    const path = session
      ? pathOf(action === 'pause' ? 'pauseTranscriptionSession' : 'resumeTranscriptionSession', session)
      : pathOf(action === 'pause' ? 'pauseTranscript' : 'resumeTranscript', transcriptId);
    // Resuming states consent again; the visitor speaking is the one who gives it.
    const body = action === 'resume' ? { at: new Date().toISOString(), consentGiven: true } : { at: new Date().toISOString() };
    const done = await send('POST', path, body);
    if (!done.ok) { say(`Couldn't ${action}: ${done.body?.message ?? done.status}`); return; }
    offTheRecord = !offTheRecord;
    showControls(true);
    refresh();
  };

  // A session takes a moment to finish: the last audio is sent and the last
  // text comes back. The page keeps reading until it's closed (refresh).
  stop.onclick = async () => {
    record.disabled = true;
    stop.disabled = true;
    const path = session ? pathOf('stopTranscriptionSession', session) : pathOf('closeTranscript', transcriptId);
    await send('POST', path, { at: new Date().toISOString() });
    await refresh();
  };

  const draw = () => {
    drawTabs();
    drawProfile();
    drawSetup();
    drawCompose();
    drawNotices();
    showControls(false);
    say(mode === 'spoken'
      ? 'Pick what to listen to, then Start.'
      : 'Start, then type a message.');
  };
  draw();
}
