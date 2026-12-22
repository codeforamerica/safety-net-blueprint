/**
 * `transcription-profile`: the settings a conversation runs under, each
 * changeable through the profiles API, as an administrator would: which
 * transcription service, which language, and how long it waits in silence
 * before closing. The services and languages offered are the ones the set's
 * profiles use; the services, only those the environment starts a stream
 * with, as its environment endpoint says.
 */

import { html, nothing } from 'lit';
import { ContextConsumer } from '@lit/context';
import { Task, TaskStatus, initialState } from '@lit/task';
import { BlueprintElement, EventStream } from '@codeforamerica/blueprint-core/web-components';
import { conversationContext } from './conversation.js';
import { labelOf, descriptionOf } from './labels.js';
import { answeredValues } from './environment.js';

/** What the person is told when the settings can't be loaded, or changed. */
const LOAD = 'Couldn\'t load the transcription settings.';
const CHANGE = 'Couldn\'t change the transcription settings.';

/** The quiet-time limits offered, as ISO 8601 durations. */
const LIMITS = ['PT30S', 'PT1M', 'PT5M', 'PT30M'];

/**
 * An ISO 8601 duration in words, as the browser says it (Intl.DurationFormat):
 * PT30M → 30 minutes. As written, where the browser can't.
 */
const durationName = (iso) => {
  const [, hours, minutes, seconds] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso ?? '') ?? [];
  try {
    return new Intl.DurationFormat(['en'], { style: 'long' }).format({ hours: Number(hours ?? 0), minutes: Number(minutes ?? 0), seconds: Number(seconds ?? 0) });
  } catch {
    return iso;
  }
};

/** A language tag in words, as the browser names it: en-US → American English. */
const languageName = (tag) => {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(tag) ?? tag; } catch { return tag; }
};

/** Reads the profile and the set's others, and changes it, each a Task (@lit/task). */
class Profile {
  constructor(host) {
    // The profile and the set's others, once there's a client and a profile,
    // and again when either changes.
    this.load = new Task(host, {
      args: () => [host.clients.transcription, host.profileId],
      task: async ([transcription, profileId]) => {
        if (!transcription || !profileId) return initialState;
        const [found, all] = await Promise.all([
          transcription.getTranscriptionProfile({ path: { profileId }, throwOnError: true }),
          transcription.listTranscriptionProfiles({ query: { limit: 100 }, throwOnError: true }),
        ]);
        const profiles = all.data?.items ?? [];
        return {
          profile: found.data,
          providers: [...new Set(profiles.map((each) => each.provider).filter((each) => each && each !== 'none'))],
          languages: [...new Set(profiles.flatMap((each) => each.languages ?? []))],
        };
      },
      onComplete: ({ profile }) => host.dispatchEvent(new CustomEvent('transcription-profile-changed', { bubbles: true, composed: true, detail: { profile } })),
      onError: (error) => host.failed(LOAD, error),
    });
    // The services the environment starts a stream with, by a session's
    // adapter (startStream); without its answer, every one is offered.
    this.environment = new Task(host, {
      args: () => [host.clients.platform],
      task: async ([platform]) => (platform ? answeredValues((await platform.getEnvironment({ throwOnError: true })).data, 'startStream', 'provider') : initialState),
      onError: (error) => host.failed('Couldn\'t check which transcription services are available here.', error),
    });
    this.change = new Task(host, {
      autoRun: false,
      task: async ([patch]) => {
        await host.clients.transcription.updateTranscriptionProfile({ path: { profileId: host.profileId }, body: patch, throwOnError: true });
      },
      onError: (error) => host.failed(CHANGE, error),
    });
    // Read again when it changes, here or anywhere else.
    new EventStream(host, () => (host.profileId ? { subject: host.profileId } : null), () => this.load.run());
  }

  /** What to tell the person: that the settings couldn't be loaded, or changed. */
  get problem() {
    return this.load.status === TaskStatus.ERROR ? LOAD : this.change.status === TaskStatus.ERROR ? CHANGE : null;
  }

  /** The services offered: the set's profiles', those the environment answers for. */
  get providers() {
    const answered = this.environment.value ?? null;
    return (this.load.value?.providers ?? []).filter((each) => answered === null || answered.includes(each));
  }
}

/**
 * The settings a conversation runs under, each changeable: which
 * transcription service, which language, and how long it waits in silence
 * before closing.
 *
 * @fires transcription-profile-changed - The profile was read or changed; detail: { profile }
 * @fires blueprint-error - A call failed; detail: an Error, its message what the person is told, its cause what went wrong
 */
export class TranscriptionProfile extends BlueprintElement {
  static properties = {
    /** The id of the profile to show. */
    profileId: { type: String, attribute: 'profile-id' },
    /** Whether it can't be changed. It can't, either, while the conversation of the area it's in runs. */
    disabled: { type: Boolean },
  };

  #conversation = new ContextConsumer(this, { context: conversationContext, subscribe: true });

  #profile = new Profile(this);

  render() {
    const { transcription } = this.clients;
    const { problem, providers } = this.#profile;
    const { profile, languages: offered = [] } = this.#profile.load.value ?? {};
    if (!profile) return problem ? this.blocks.status({ label: problem }) : nothing;
    const { provider, languages = [], idleTimeout } = profile;
    const field = (name) => labelOf(transcription, 'schema', `transcriptionProfile.${name}`, name);
    const service = (id) => labelOf(transcription, 'registry', `transcription-services.${id}`, id);
    const choose = (name, options, value, onChange) => this.blocks.combobox({
      label: field(name),
      options: (options.some((option) => option.value === value) ? options : [...options, { value, label: value }]),
      value,
      disabled: this.disabled || Boolean(this.#conversation.value?.running),
      onChange,
    });
    const change = (patch) => this.#profile.change.run([patch]);

    return html`${this.blocks.group({
      label: field('provider'),
      control: provider === 'none'
        ? service('none')
        : choose('provider', [...new Set([...providers, provider])].map((id) => ({ value: id, label: service(id) })), provider,
          (value) => change({ provider: value })),
    })}${provider === 'none' ? nothing : this.blocks.group({
      label: field('languages'),
      control: choose('languages', [...new Set([...offered, languages[0]].filter(Boolean))].map((tag) => ({ value: tag, label: languageName(tag) })),
        languages[0] ?? '', (value) => change({ languages: [value] })),
    })}${this.blocks.group({
      label: field('idleTimeout'),
      control: choose('idleTimeout', LIMITS.map((value) => ({ value, label: durationName(value) })), idleTimeout, (value) => change({ idleTimeout: value })),
      hint: descriptionOf(transcription, 'schema', 'transcriptionProfile.idleTimeout'),
    })}${problem ? this.blocks.status({ label: problem }) : nothing}`;
  }
}

customElements.define('transcription-profile', TranscriptionProfile);
