/**
 * The playground's conversation moment: two people talk or type, and the
 * conversation is kept as a transcript.
 *
 * The page puts transcription's components together, as an app would: the
 * profile the conversation runs under, the controls that start and stop it,
 * the transcript, and, typed, a box per speaker. They call the transcription
 * API through the set's client, which the page points at its mock, logging
 * what it sends for the Activity pane (activity.js).
 *
 * Spoken, the controls start a session, and its adapter, as the site's
 * routing has it (Whisper, in the harness), hears what the person picked here
 * (as-microphone.js) and publishes the lines. Typed, there's no session and
 * no service: each message is added as it's sent, as a chat app does.
 *
 * Beside them the page has its own pieces: what to listen to, what to notice
 * and the scenarios that show it step by step. It also plays the timer
 * service, which the mock leaves to someone else: a timer the conversation
 * asks for fires when it's due (timerService).
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { answerMicrophone } from './as-microphone.js';
import { loggedFetch, logError, causeText } from '../try-it/activity.js';
import { mockChanged } from '../try-it/control-panel.js';
import { waitingTimers } from '../try-it/event-trail.js';
import { POINTER, unlinkHiddenIn } from '../lib/hidden-sections.js';

const ORIGIN = 'http://mock.invalid';
const CALLER = 'playground-staff';
/** The client a transcript says produced it: this page. */
const CLIENT = 'blueprint-playground/1.0.0';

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
 * @param {{ mock: () => object, where: { scope: string }, components: { provide: Function },
 *   contracts: object, spoken?: string, typed?: string, model?: string, sample?: string,
 *   scenarios: { spoken?: { href: string, title: string }[], typed?: { href: string, title: string }[] } }} options -
 *   The page's mock; where Activity keeps what was sent; the packages'
 *   components and the set's clients (components.js); the environment's
 *   contracts, which the page's mock runs; the profiles for spoken and typed
 *   conversations (either may be missing); the model a spoken one asks its
 *   service for; the site's sample audio; and the scenarios that show each
 *   step by step
 */
export function mountConversation(root, { mock, where, components, contracts, spoken, typed, model = null, sample = null, scenarios = {} }) {
  const modes = [spoken && 'spoken', typed && 'typed'].filter(Boolean);
  let mode = modes[0];
  // What's heard: a recording (the site's sample, or the person's own file),
  // the room (the microphone), or a call (the microphone and a call's tab).
  // A recording of the sample first, when the site has one: nothing to pick to try it.
  let audio = sample ? 'recording' : 'microphone';
  let ownFile = !sample;
  let file = null;
  let sampled = null;
  let running = false;
  // Leaving the page ends the conversation, so while one is going the
  // browser asks first: Back, a link, a reload or closing the tab.
  addEventListener('beforeunload', (event) => { if (running) event.preventDefault(); });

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

  // The components' requests go to the page's mock, logged for Activity, but
  // not their reading what happened, as an app does over and over.
  const logged = loggedFetch((request) => mock().fetch(request), where, {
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
  const conversation = el('div', '', 'pg-conversation');
  const notices = el('aside', '', 'pg-notices');
  root.append(conversation, notices);
  const clients = components.provide(conversation, { baseOf, fetch: logged, headers: { 'X-Caller-Id': CALLER } }).value;
  // What went wrong when a component's call fails goes to Activity; the
  // component says only a few words.
  conversation.addEventListener(components.errorEvent, ({ detail }) => {
    logError(where, { time: new Date().toISOString(), message: detail.message, cause: causeText(detail.cause) });
    mockChanged();
  });
  const { platform } = clients;

  /**
   * The timer service, for the timers this page's mock asks for: each one
   * fires when it's due, through the mock's own stub for it, as Activity's
   * Fire does (control-panel.js). The stub is the mock's, not the contracts'.
   */
  const scheduled = new Map();
  const timerService = async () => {
    const events = (await platform.listEvents({ query: { limit: 1000 } })).data?.items ?? [];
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
        await logged(new Request(`${ORIGIN}/mock/stubs/events`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ on: request.type, match: { 'data.timerId': timerId } }),
        }));
      }, Math.max(0, due - Date.now())));
    }
  };
  /** Run the timer service on each timer event, until the conversation ends. */
  let timers = null;
  const followTimers = async () => {
    timers = new AbortController();
    timerService();
    const { stream } = await platform.streamEvents({ query: { type: 'platform.timer.*' }, signal: timers.signal });
    try {
      for await (const event of stream) if (event) timerService();
    } catch {
      // Stopped when the conversation ended.
    }
  };

  const tabs = el('div', '', 'pg-modes');
  const setup = el('div', '', 'pg-setup');
  const prompt = el('p', '', 'pg-status');

  // The page's own pieces lock while a conversation runs.
  const lock = (locked) => {
    running = locked;
    for (const control of [...tabs.querySelectorAll('button'), ...setup.querySelectorAll('input, button')]) control.disabled = locked;
  };
  conversation.addEventListener('transcription-started', () => {
    prompt.textContent = '';
    lock(true);
    followTimers();
  });
  conversation.addEventListener('transcription-ended', () => {
    timers?.abort();
    for (const handle of scheduled.values()) clearTimeout(handle);
    scheduled.clear();
    lock(false);
  });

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
        draw();
      };
      tabs.append(tab);
    }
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
    // The sample, ready before Start, for the session's adapter to hear.
    if (audio === 'recording' && !ownFile) loadSample();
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

  const draw = () => {
    const profileId = mode === 'spoken' ? spoken : typed;
    const component = (tag, properties = {}) => Object.assign(document.createElement(tag), properties);
    // Transcription's components, in an area holding the conversation, made
    // anew for each one. Being in it is all that connects them.
    const area = component('transcription-conversation');
    area.append(
      component('transcription-profile', { profileId }),
      setup,
      component('transcription-controls', { profileId, client: CLIENT, ...(model ? { model } : {}) }),
      prompt,
      component('transcription-transcript'),
      ...(mode === 'typed' ? [component('transcription-messages')] : []),
    );
    conversation.replaceChildren(tabs, area);
    drawTabs();
    drawSetup();
    drawNotices();
    prompt.textContent = mode === 'spoken'
      ? 'Pick what to listen to, then Start.'
      : 'Start, then type a message.';
  };
  draw();
}
