/**
 * Transcription's conversation demo: two people talk or type, and the
 * conversation is kept as a transcript.
 *
 * Spoken, it runs as an app would: it creates a transcription session under
 * a profile with a transcription service and starts it, and the session's
 * adapter, as the environment's routing has it (Whisper, in a page), hears
 * what the person picked (as-microphone.js) and publishes the lines. Typed,
 * there's no session and no service: it creates a transcript under a profile
 * with none and adds each message itself, as a chat app does.
 *
 * Pause and Resume, the contracts' own commands, take the conversation off
 * the record and back on it. What the demo says about each state is the
 * contracts' own description of it, and what it calls things is the set's
 * annotations (from-contracts.js).
 *
 * The profile the conversation runs under is shown, and its quiet-time
 * limit can be changed before starting, through the profiles API, as an
 * administrator would.
 *
 * It's an app like any other: given a fetch, where each context's API is,
 * the set's contracts and its settings, it works against whatever serves
 * them, a mock in a page or a real deployment. It reads what happened through
 * the API, polling the transcript's entries and the session's events. A
 * timer the transcript asks for, such as closing after a quiet stretch, is
 * the deployment's scheduler's to fire.
 */

import { extract } from '@codeforamerica/blueprint-core/browser';
import { answerMicrophone } from './as-microphone.js';
import { fromContracts } from './from-contracts.js';

/** Who the demo calls as (X-Caller-Id). */
const CALLER = 'transcription-demo';
/** The client a transcript says produced it: this demo. */
const CLIENT = 'transcription-demo/1.0.0';
const EVENT = 'transcription.session.';

/** The quiet-time limits a person can pick, as ISO 8601 durations. */
const LIMITS = [['PT30S', '30 seconds'], ['PT1M', '1 minute'], ['PT5M', '5 minutes'], ['PT30M', '30 minutes']];

/** A state's id as words: `connected` → Connected, `idle_check` → Idle check. */
export const stateName = (id) => {
  const words = String(id).replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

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

/**
 * The demo's look. Its colors are the page's theme colors where it has them
 * (--color-primary and --color-secondary-lighter), else its own.
 */
const STYLE = `
  .pg-demo { --ink: #1a1a1a; --muted: #555; --line: #e2e2e2; --card: #fff;
    --accent: var(--color-primary, #2b6cb0); --soft: var(--color-secondary-lighter, #eef4fb); color: var(--ink); }
  .pg-demo { display: grid; grid-template-columns: minmax(0, 1fr) 18rem; gap: 1.5rem; align-items: start; }
  @media (max-width: 800px) { .pg-demo { grid-template-columns: 1fr; } }
  .pg-conversation { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 1rem; }
  .pg-modes { display: flex; gap: 0; margin-bottom: .75rem; }
  .pg-modes button { font: inherit; font-weight: 600; font-size: 13px; padding: 4px 14px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; }
  .pg-modes button:first-child { border-radius: 4px 0 0 4px; }
  .pg-modes button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
  .pg-modes button[aria-pressed="true"] { background: var(--accent); color: #fff; }
  .pg-setup fieldset { border: 0; padding: 0; margin: 0 0 .75rem; display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; }
  .pg-setup legend { font-weight: 600; float: left; margin-right: .5rem; }
  .pg-audio { display: grid; grid-template-columns: max-content max-content 1fr; gap: .35rem .75rem; align-items: center; margin-bottom: .75rem; }
  .pg-audio-legend { font-weight: 600; }
  .pg-uses { color: var(--muted); font-size: 14px; display: inline-flex; align-items: center; gap: .35rem; flex-wrap: wrap; }
  .pg-uses .pg-switch { font: inherit; padding: 0; border: 0; background: none; color: var(--accent); text-decoration: underline; cursor: pointer; }
  .pg-option { display: inline-flex; align-items: center; gap: .35rem; white-space: nowrap; }
  .pg-choose { font: inherit; font-weight: 600; font-size: 12px; padding: 2px 10px; border-radius: 4px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; margin-left: .25rem; }
  .pg-chosen { font-size: 13px; color: var(--muted); max-width: 14rem; overflow: hidden; text-overflow: ellipsis; }
  .pg-controls { display: flex; gap: .5rem; flex-wrap: wrap; }
  .pg-controls button { font: inherit; font-weight: 600; font-size: 14px; padding: 6px 16px; border-radius: 4px; border: 1px solid var(--accent); background: var(--accent); color: #fff; cursor: pointer; }
  .pg-controls button + button { background: #fff; color: var(--accent); }
  .pg-controls button:disabled { opacity: .5; cursor: default; }
  .pg-status { color: var(--muted); margin: .5rem 0; min-height: 1.5em; }
  .pg-transcript { list-style: none; margin: 0; padding: .5rem; min-height: 12rem; max-height: 28rem; overflow: auto; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
  .pg-row { display: flex; gap: .5rem; padding: 3px 0; align-items: baseline; flex-wrap: wrap; }
  .pg-row time { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .pg-who { font-weight: 600; font-size: 13px; min-width: 3.5rem; }
  .pg-heard .pg-text { color: #999; }
  .pg-note { color: #999; font-size: 12px; }
  .pg-pause, .pg-gap { color: var(--muted); font-style: italic; border-top: 1px dashed var(--line); border-bottom: 1px dashed var(--line); margin: 2px 0; }
  .pg-compose { display: grid; gap: .4rem; margin-top: .75rem; }
  .pg-message { display: flex; gap: .5rem; align-items: center; }
  .pg-message input { flex: 1; font: inherit; padding: 4px 8px; border: 1px solid #c7c4ea; border-radius: 4px; }
  .pg-message button { font: inherit; font-weight: 600; font-size: 13px; padding: 4px 12px; border-radius: 4px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; }
  .pg-profile { margin-bottom: .75rem; }
  .pg-profile-box { border: 1px solid var(--line); border-radius: 6px; padding: .5rem .75rem; background: var(--soft); font-size: 14px; }
  .pg-profile-head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  .pg-profile-rows { display: grid; grid-template-columns: max-content 1fr; gap: .3rem .75rem; align-items: center; margin-top: .4rem; }
  .pg-profile-label { color: var(--muted); }
  .pg-profile-rows select { font: inherit; }
  .pg-profile-note { margin: .4rem 0 0; font-size: 13px; color: #8a6d3b; }
  .pg-refused { color: #b02b2b; font-size: 13px; margin: 0; min-height: 1.2em; }
  .pg-notices { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: .75rem 1rem; }
  .pg-notices h2 { font-size: 1rem; margin: 0 0 .5rem; color: var(--accent); }
  .pg-notice { border-top: 1px solid var(--line); padding: .4rem 0; }
  .pg-notice summary { cursor: pointer; font-weight: 600; }
  .pg-notice p { margin: .4rem 0 0; font-size: 14px; color: var(--muted); }
  .pg-scenarios { font-size: 13px; margin: .75rem 0 0; }
`;

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

/**
 * Draw the conversation demo in an element.
 *
 * @param {HTMLElement} root
 * @param {{ fetch: (request: Request) => Promise<Response>, apis: Record<string, string>, contracts: object,
 *   settings?: { playground?: { spoken?: string, typed?: string, sample?: string } } }} given -
 *   fetch: what it sends with; apis: where each context's API is, by context,
 *   such as `{ transcription: 'https://…/transcription' }`; contracts: the
 *   set's contracts, as core's artifact (extract); settings: the set's
 *   settings for the transcription package (settingsSchema in its blueprint.yaml),
 *   a sample a `data:` URL
 * @returns {() => void} Takes it down again
 */
export function mountConversation(root, { fetch, apis, contracts, settings = {} }) {
  root.classList.add('pg-demo');
  const { operations, speakers, states, services, choices, profiles, labels } = fromContracts(extract(contracts, 'docs'));
  const spoken = settings.playground?.spoken ?? profiles.spoken;
  const typed = settings.playground?.typed ?? profiles.typed;
  const sample = settings.playground?.sample ?? null;
  /** An operation's address, with its path parameters filled in, in order. */
  const urlOf = (operationId, ...values) => {
    let i = 0;
    const { domain, path } = operations[operationId];
    return `${apis[domain] ?? ''}${path.replace(/\{[^}]+\}/g, () => encodeURIComponent(values[i++]))}`;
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
  const leaving = (event) => { if (polling) event.preventDefault(); };
  addEventListener('beforeunload', leaving);

  answerMicrophone(() => (audio === 'microphone' ? { microphone: true }
    : audio === 'call' ? { call: true }
    : !ownFile ? (sampled ? { recording: sampled } : null)
      : file ? { recording: file } : null));

  /** The sample conversation, read the first time it's picked. */
  const loadSample = async () => {
    if (!sampled) sampled = await (await fetch(sample)).blob();
  };

  /** A request to an API. */
  const send = async (method, url, body, headers = {}) => {
    const response = await fetch(new Request(url, {
      method,
      headers: { 'X-Caller-Id': CALLER, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }));
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: response.status, ok: response.ok, body: json };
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
  root.append(Object.assign(el('style'), { textContent: STYLE }), conversation, notices);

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
    const found = await send('GET', urlOf('getTranscriptionProfile', id));
    if (!found.ok) return;
    const { provider, languages = [], idleTimeout } = found.body;
    providers[mode] = provider;
    const change = async (patch) => {
      const changed = await send('PATCH', urlOf('updateTranscriptionProfile', id), patch);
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

    box.append(head, rows);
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
    // A button, since it acts on the page rather than going anywhere, that reads as a link beside the text.
    const link = (text, onclick) => Object.assign(el('button', text, 'pg-switch'), { type: 'button', onclick });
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
        const added = await send('POST', urlOf('addTranscriptEntry', transcriptId),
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
      send('GET', `${urlOf('listTranscriptEntries', transcriptId)}?limit=500`),
      session ? send('GET', urlOf('getSession', session)) : send('GET', urlOf('getTranscript', transcriptId)),
      session ? send('GET', `${urlOf('listEvents')}?subject=${session}&limit=500`) : Promise.resolve({ body: { items: [] } }),
    ]);
    drawRows(transcriptRows(entries.body?.items ?? [], lineInProgress(events.body?.items ?? [])));
    const state = current.body?.status;
    const said = (session ? states.session : states.transcript)[state];
    if (said) say(said, stateName(state));
    if (state === 'closed' || state === 'failed') finish();
  };

  const finish = () => {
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
        const created = await send('POST', urlOf('createSession'), bodyFor('createSession', spoken, now));
        if (!created.ok) { say(`Couldn't start: ${created.body?.message ?? created.status}`); return; }
        session = created.body.id;
        const started = await send('POST', urlOf('startSession', session), {});
        if (!started.ok) { say(`Couldn't start: ${started.body?.message ?? started.status}`); return; }
        transcriptId = started.body?.transcriptId ?? (await send('GET', urlOf('getSession', session))).body?.transcriptId;
      } else {
        session = null;
        const created = await send('POST', urlOf('createTranscript'), bodyFor('createTranscript', typed, now));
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
      ? urlOf(action === 'pause' ? 'pauseSession' : 'resumeSession', session)
      : urlOf(action === 'pause' ? 'pauseTranscript' : 'resumeTranscript', transcriptId);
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
    const path = session ? urlOf('stopSession', session) : urlOf('closeTranscript', transcriptId);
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
  return () => {
    clearInterval(polling);
    polling = null;
    removeEventListener('beforeunload', leaving);
    root.replaceChildren();
  };
}
