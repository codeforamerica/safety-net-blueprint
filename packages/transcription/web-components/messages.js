/**
 * `transcription-messages`: a box to type a message as each speaker, for a
 * typed conversation such as a chat. Each message is added to the transcript
 * as a line, with its speaker, at once.
 */

import { html, nothing } from 'lit';
import { ContextConsumer } from '@lit/context';
import { Task, TaskStatus } from '@lit/task';
import { BlueprintElement } from '@codeforamerica/blueprint-core/web-components';
import { conversationContext } from './conversation.js';
import { labelOf } from './labels.js';

/** What the person is told when a message can't be added. */
const NOT_KEPT = 'The message wasn\'t kept.';

/** Adds each speaker's message to the transcript. */
class Messages {
  /** What each speaker has typed and not yet sent, by speaker. */
  drafts = {};

  constructor(host) {
    this.host = host;
    // Adding one message as a line (@lit/task), run for each Send.
    this.add = new Task(host, {
      autoRun: false,
      task: async ([transcriptId, speaker, text]) => {
        const at = new Date().toISOString();
        await host.clients.transcription.addTranscriptEntry({
          path: { transcriptId },
          body: { kind: 'line', startedAt: at, endedAt: at, text, speaker },
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          throwOnError: true,
        });
        this.type(speaker, '');
      },
      onError: (error) => host.failed(NOT_KEPT, error),
    });
  }

  type(speaker, text) {
    this.drafts = { ...this.drafts, [speaker]: text };
    this.host.requestUpdate();
  }

  send(speaker) {
    const { transcriptId } = this.host.current;
    const text = (this.drafts[speaker] ?? '').trim();
    if (text && transcriptId) this.add.run([transcriptId, speaker, text]);
  }
}

/**
 * A box to type a message as each speaker, for a typed conversation such as a
 * chat; each message is added to the transcript as a line at once. It adds to
 * the conversation of the area it's in while it runs, or the transcript it's
 * given.
 *
 * @fires blueprint-error - A call failed; detail: an Error, its message what the person is told, its cause what went wrong
 */
export class TranscriptionMessages extends BlueprintElement {
  static properties = {
    /** The id of the transcript to add messages to, when it isn't the conversation of the area it's in. */
    transcriptId: { type: String, attribute: 'transcript-id' },
    /**
     * The speakers who get a box, such as `staff client`; every speaker when
     * not set. As an attribute, separated by spaces, as `class` is.
     */
    speakers: {
      type: Array,
      converter: {
        fromAttribute: (value) => value?.split(/\s+/).filter(Boolean),
        toAttribute: (value) => value?.join(' '),
      },
    },
  };

  #conversation = new ContextConsumer(this, { context: conversationContext, subscribe: true });
  #messages = new Messages(this);

  /** The transcript it adds to, and whether it's taking messages. */
  get current() {
    const conversation = this.#conversation.value ?? {};
    return this.transcriptId
      ? { transcriptId: this.transcriptId, open: true }
      : { transcriptId: conversation.transcriptId, open: Boolean(conversation.running && conversation.transcriptId) };
  }

  render() {
    const { transcription } = this.clients;
    const messages = this.#messages;
    const disabled = !transcription || !this.current.open;
    const speakers = this.speakers ?? Object.values(transcription?.Speaker ?? {});
    return html`${speakers.map((speaker) => {
      const who = labelOf(transcription, 'schema', `transcriptEntry.speaker.${speaker}`, speaker);
      return this.blocks.group({
        label: who,
        control: html`${this.blocks.textbox({
          label: `${who}'s message`,
          placeholder: `${who}: type a message`,
          value: messages.drafts[speaker] ?? '',
          disabled,
          onInput: (text) => messages.type(speaker, text),
          onSubmit: () => messages.send(speaker),
        })} ${this.blocks.button({ label: 'Send', disabled, onPress: () => messages.send(speaker) })}`,
      });
    })}${messages.add.status === TaskStatus.ERROR ? this.blocks.status({ label: NOT_KEPT }) : nothing}`;
  }
}

customElements.define('transcription-messages', TranscriptionMessages);
