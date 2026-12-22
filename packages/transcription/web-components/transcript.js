/**
 * `transcription-transcript`: what's been said in a conversation, line by
 * line, with who said it and when, and the stretches that were off the record
 * or not captured. While a session transcribes it, the line still being heard
 * shows last, and can change until it's finished.
 */

import { html, nothing } from 'lit';
import { ContextConsumer } from '@lit/context';
import { Task, TaskStatus, initialState } from '@lit/task';
import { BlueprintElement, EventStream } from '@codeforamerica/blueprint-core/web-components';
import { conversationContext } from './conversation.js';
import { labelOf, descriptionOf } from './labels.js';
import { heardAfter, heardAfterEntry, stillHeard } from './heard.js';

/** What the person is told when the transcript can't be loaded. */
const LOAD = 'Couldn\'t load the transcript.';

/**
 * What's been said in a conversation, line by line, with who said it and
 * when, and the stretches off the record or not captured; while a session
 * transcribes it, the line still being heard, last. It shows the
 * conversation of the area it's in, or the transcript it's given.
 *
 * @fires blueprint-error - A call failed; detail: an Error, its message what the person is told, its cause what went wrong
 */
export class TranscriptionTranscript extends BlueprintElement {
  static properties = {
    /** The id of the transcript to show, when it isn't the conversation of the area it's in. */
    transcriptId: { type: String, attribute: 'transcript-id' },
    /** The id of the session transcribing it, if one is, for the line still being heard. */
    sessionId: { type: String, attribute: 'session-id' },
  };

  #conversation = new ContextConsumer(this, { context: conversationContext, subscribe: true });
  /** The lines still being heard, by their key, from the session's events, and the transcript they're of. */
  #heard = new Map();
  #heardOf = null;

  /** Its entries, once there's a client and a transcript, and again when either changes (@lit/task). */
  #entries = new Task(this, {
    args: () => [this.clients.transcription, this.#transcriptId],
    task: async ([transcription, transcriptId]) => {
      if (!transcription || !transcriptId) return initialState;
      const { data } = await transcription.listTranscriptEntries({ path: { transcriptId }, query: { limit: 500 }, throwOnError: true });
      return { transcriptId, items: data?.items ?? [] };
    },
    onError: (error) => this.failed(LOAD, error),
  });

  constructor() {
    super();
    // Each entry added or changed: its event's subject is the entry, and a
    // new one's data names its transcript.
    // A finished line it came from shows until the entries read include it.
    new EventStream(this, () => (this.#transcriptId ? { type: 'transcription.transcript_entry.*' } : null), async (event) => {
      if (event.data?.transcriptId !== this.#transcriptId && !this.#items.some((entry) => entry.id === event.subject)) return;
      await this.#entries.run();
      this.#heard = heardAfterEntry(this.#heard, event.causationid);
      this.requestUpdate();
    });
    // The session's lines as they're heard, and once each is finished.
    new EventStream(this, () => (this.#sessionId ? { subject: this.#sessionId, type: 'transcription.session.line_*' } : null), (event) => {
      this.#heard = heardAfter(this.#heard, event);
      this.requestUpdate();
    });
  }

  get #transcriptId() {
    return this.transcriptId ?? this.#conversation.value?.transcriptId;
  }

  get #sessionId() {
    return this.sessionId ?? this.#conversation.value?.sessionId;
  }

  /** The entries of the transcript shown, as last loaded. */
  get #items() {
    const loaded = this.#entries.value;
    return loaded && loaded.transcriptId === this.#transcriptId ? loaded.items : [];
  }

  willUpdate() {
    // Another transcript's lines still being heard aren't this one's.
    if (this.#heardOf === this.#transcriptId) return;
    this.#heard = new Map();
    this.#heardOf = this.#transcriptId;
  }

  render() {
    const { transcription } = this.clients;
    const speaker = (value) => labelOf(transcription, 'schema', `transcriptEntry.speaker.${value}`, value);
    const items = [...this.#items]
      .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
      .map((entry) => (entry.kind === 'line'
        ? { kind: 'line', time: entry.startedAt, author: speaker(entry.speaker), text: entry.text ?? '' }
        : {
          kind: entry.kind,
          time: entry.startedAt,
          author: labelOf(transcription, 'schema', `transcriptEntry.kind.${entry.kind}`, entry.kind),
          text: descriptionOf(transcription, 'schema', `transcriptEntry.kind.${entry.kind}`) ?? '',
        }));
    // Lines finished but not yet among the entries read, then the one still being heard.
    for (const line of this.#heard.values()) {
      if (line.finished && line.text) items.push({ kind: 'line', author: line.speaker ? speaker(line.speaker) : undefined, text: line.text });
    }
    const heard = stillHeard(this.#heard);
    // What a line still being heard is, from the session's line_updated event's annotation.
    const hearing = 'transcription.session.line_updated';
    const note = [labelOf(transcription, 'events', hearing, 'line_updated'), descriptionOf(transcription, 'events', hearing)].filter(Boolean).join('. ');
    if (heard?.text) items.push({ kind: 'in-progress', author: heard.speaker ? speaker(heard.speaker) : undefined, text: heard.text, note });
    return html`${this.blocks.log({ label: labelOf(transcription, 'schema', 'transcript', 'transcript'), items })}${this.#entries.status === TaskStatus.ERROR ? this.blocks.status({ label: LOAD }) : nothing}`;
  }
}

customElements.define('transcription-transcript', TranscriptionTranscript);
