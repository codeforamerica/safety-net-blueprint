/**
 * `transcription-controls`: Start, Pause or Resume, and Stop for one
 * conversation under a profile, with the state it's in. Starting and resuming
 * each need a person to confirm, with a checkbox, that everyone the state
 * requires has consented to recording; it clears once used, so resuming asks
 * again, as the contracts do. Under a profile whose
 * provider is `none`, such as a chat's, it keeps a transcript of its own;
 * under any other, it runs a session, which transcribes what's said.
 *
 * It fires `transcription-started` when the conversation starts and
 * `transcription-ended` when it's over, each with the transcript's and the
 * session's ids. The conversation area it's in takes the conversation from
 * them, for the components beside it (conversation.js); a page can too.
 */

import { html, nothing } from 'lit';
import { Task, TaskStatus, initialState } from '@lit/task';
import { BlueprintElement, EventStream } from '@codeforamerica/blueprint-core/web-components';
import { labelOf, descriptionOf } from './labels.js';

/** The states a conversation doesn't come back from. */
const ENDED = new Set(['closed', 'failed']);

/**
 * Starts, pauses, resumes and stops the conversation, and follows its state,
 * each a Task (@lit/task); the last that failed says what went wrong.
 */
class Conversation {
  transcriptId = null;
  sessionId = null;
  status = null;
  offTheRecord = false;
  stopping = false;
  /** Whether the person has confirmed consent, for the next Start or Resume. */
  consented = false;
  /** What the person is told about the last thing that failed, until something works. */
  problem = null;

  constructor(host) {
    this.host = host;
    /**
     * A Task that runs `task`, and when it fails, tells the person `message`,
     * or what a function of it gives then, and the page what went wrong.
     */
    const action = (message, task, options = {}) => new Task(host, {
      autoRun: false,
      ...options,
      task: async (args, signal) => {
        this.problem = null;
        return task(args, signal);
      },
      onError: (error) => { this.problem = host.failed(typeof message === 'function' ? message() : message, error); },
    });
    // The profile, for whether the conversation is typed: once there's a
    // client and a profile, and again when either changes.
    this.profile = action('Couldn\'t load the transcription settings.', async ([transcription, profileId]) => {
      if (!transcription || !profileId) return initialState;
      const { data } = await transcription.getTranscriptionProfile({ path: { profileId }, throwOnError: true });
      return { typed: data.provider === 'none' };
    }, { autoRun: true, args: () => [host.clients.transcription, host.profileId] });
    this.start = action('Couldn\'t start the conversation.', () => this.#start());
    this.toggleRecord = action(() => `Couldn't ${this.offTheRecord ? 'resume' : 'pause'} the conversation.`, () => this.#toggleRecord());
    this.stop = action('Couldn\'t stop the conversation.', () => this.#stop());
    this.read = action('Couldn\'t load the conversation.', () => this.#read());
    // Its state, read again on each event about it, until it's over.
    new EventStream(host, () => (this.running ? { subject: this.sessionId ?? this.transcriptId } : null), () => this.read.run());
  }

  /** Whether the profile keeps a typed transcript, with no session. */
  get typed() {
    return this.profile.value?.typed ?? false;
  }

  /** Whether the profile has been read, so Start knows what to start. */
  get ready() {
    return this.profile.status === TaskStatus.COMPLETE;
  }

  get object() {
    return this.typed ? 'transcript' : 'session';
  }

  get running() {
    return Boolean(this.transcriptId) && !ENDED.has(this.status);
  }

  #fire(type) {
    this.host.dispatchEvent(new CustomEvent(type, {
      bubbles: true,
      composed: true,
      detail: { transcriptId: this.transcriptId, sessionId: this.sessionId },
    }));
  }

  async #start() {
    const { transcription } = this.host.clients;
    const { profileId, subjectType, subjectId, client, model } = this.host;
    const body = {
      profileId,
      client,
      startedAt: new Date().toISOString(),
      consentGiven: this.consented,
      ...(model && !this.typed ? { model } : {}),
      ...(subjectType ? { subjectType } : {}),
      ...(subjectId ? { subjectId } : {}),
    };
    this.offTheRecord = false;
    this.stopping = false;
    this.status = null;
    if (this.typed) {
      const { data } = await transcription.createTranscript({ body, throwOnError: true });
      this.sessionId = null;
      this.transcriptId = data.id;
    } else {
      const { data: created } = await transcription.createSession({ body, throwOnError: true });
      const sessionId = created.id;
      const { data: started } = await transcription.startSession({ path: { sessionId }, body: {}, throwOnError: true });
      this.sessionId = sessionId;
      this.transcriptId = started?.transcriptId
        ?? (await transcription.getSession({ path: { sessionId }, throwOnError: true })).data?.transcriptId;
    }
    this.consented = false;
    this.#fire('transcription-started');
    this.read.run();
  }

  /** Take the conversation off the record, or back on it. */
  async #toggleRecord() {
    const { transcription } = this.host.clients;
    const at = new Date().toISOString();
    const resume = this.offTheRecord;
    const body = resume ? { at, consentGiven: this.consented } : { at };
    await (this.typed
      ? (resume ? transcription.resumeTranscript : transcription.pauseTranscript)({ path: { transcriptId: this.transcriptId }, body, throwOnError: true })
      : (resume ? transcription.resumeSession : transcription.pauseSession)({ path: { sessionId: this.sessionId }, body, throwOnError: true }));
    this.offTheRecord = !this.offTheRecord;
    this.consented = false;
    this.read.run();
  }

  /** End it. A session takes a moment: the last audio goes and the last text comes back. */
  async #stop() {
    const { transcription } = this.host.clients;
    const body = { at: new Date().toISOString() };
    this.stopping = true;
    this.host.requestUpdate();
    try {
      await (this.typed
        ? transcription.closeTranscript({ path: { transcriptId: this.transcriptId }, body, throwOnError: true })
        : transcription.stopSession({ path: { sessionId: this.sessionId }, body, throwOnError: true }));
    } catch (error) {
      this.stopping = false;
      throw error;
    }
    this.read.run();
  }

  /** Read the conversation's state, and stop following it once it's over. */
  async #read() {
    const { transcription } = this.host.clients;
    const { data } = await (this.typed
      ? transcription.getTranscript({ path: { transcriptId: this.transcriptId }, throwOnError: true })
      : transcription.getSession({ path: { sessionId: this.sessionId }, throwOnError: true }));
    const was = this.status;
    this.status = data?.status ?? this.status;
    if (ENDED.has(this.status) && !ENDED.has(was)) {
      this.stopping = false;
      this.offTheRecord = false;
      this.#fire('transcription-ended');
    }
  }
}

/**
 * Start, Pause or Resume, and Stop for one conversation under a profile, with
 * the state it's in. A profile whose provider is `none` keeps a typed
 * transcript; any other runs a session that transcribes what's said.
 *
 * @fires transcription-started - The conversation started; detail: { transcriptId, sessionId }
 * @fires transcription-ended - The conversation is over; detail: { transcriptId, sessionId }
 * @fires blueprint-error - A call failed; detail: an Error, its message what the person is told, its cause what went wrong
 */
export class TranscriptionControls extends BlueprintElement {
  static properties = {
    /** The id of the profile a new conversation runs under. */
    profileId: { type: String, attribute: 'profile-id' },
    /** What kind of record the conversation is about, one of the set's transcript subjects. */
    subjectType: { type: String, attribute: 'subject-type' },
    /** The id of the record it's about. */
    subjectId: { type: String, attribute: 'subject-id' },
    /** The app the transcript says produced it, by name and version, such as `notes-app/1.2.0`. */
    client: { type: String },
    /** The transcription service's model, needed when the profile names a service, such as `whisper-tiny.en`. */
    model: { type: String },
  };

  #conversation = new Conversation(this);

  render() {
    const { transcription } = this.clients;
    const conversation = this.#conversation;
    const { object, running, offTheRecord, stopping } = conversation;
    const action = (id) => labelOf(transcription, 'operations', `${object}.${id}`, id);
    // Before starting, and while off the record, a person confirms consent.
    const consent = !running || offTheRecord
      ? this.blocks.checkbox({
        label: labelOf(transcription, 'schema', `${conversation.typed ? 'transcriptCreate' : 'session'}.consentGiven`, 'consent_given'),
        checked: conversation.consented,
        disabled: stopping,
        onChange: (checked) => { conversation.consented = checked; this.requestUpdate(); },
      })
      : nothing;
    const buttons = running
      ? html`${this.blocks.button({
        label: action(offTheRecord ? 'resume' : 'pause'),
        disabled: stopping || (offTheRecord && !conversation.consented),
        onPress: () => conversation.toggleRecord.run(),
      })} ${this.blocks.button({
        label: action(conversation.typed ? 'close' : 'stop'),
        disabled: stopping,
        onPress: () => conversation.stop.run(),
      })}`
      : this.blocks.button({
        label: action('start'),
        disabled: !conversation.ready || !this.client || !conversation.consented || conversation.start.status === TaskStatus.PENDING,
        onPress: () => conversation.start.run(),
      });
    const { status } = conversation;
    return html`${consent}${buttons}${status ? this.blocks.status({
      label: labelOf(transcription, 'state-machine', `${object}.${status}`, status),
      description: descriptionOf(transcription, 'state-machine', `${object}.${status}`),
    }) : nothing}${conversation.problem ? this.blocks.status({ label: conversation.problem }) : nothing}`;
  }
}

customElements.define('transcription-controls', TranscriptionControls);
