---
description: "A written record of a conversation, made live while it happens, and the profiles that say how to transcribe each kind."
---

# Transcription

Transcription is a [domain](../../blueprint-core/docs/concepts/domains.md)
of its own, in the package `@codeforamerica/contracts-transcription`. See
[Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md)
for what a domain's contracts are.

## Overview

A transcript is the written record of one conversation: who said what, and
when, including the stretches that were off the record and the stretches that
were lost. It is not tied to audio — a chat or a text-message exchange produces
one too — and everything that comes after it needs only the record, not how
it was captured: fact extraction, which pulls facts such as names and dates
out of the conversation, and the lines a
[suggestion](../../decision-support/docs/decision-support.md) cites as
evidence. The blueprint holds the record and the rules for keeping it; turning
speech into text is done by a transcription service the staff member's
software talks to directly. A contract set includes transcription by
depending on its package
([Decision 1](decisions/transcription-0001-a-context-of-its-own.md)).

## What happens during a transcribed conversation

1. Once everyone whose consent is required has consented to recording, a staff
   member starts a transcript for the conversation — an interview, say — under
   a profile: the transcription service and languages the organization chose
   for that kind of conversation. The software begins sending the audio to that service.
2. As each sentence is finished, the software reports it, with when it was
   said and who said it, and the transcript keeps it.
3. If the other person asks to go off the record, or withdraws consent, the
   staff member pauses the transcript. Nothing said while paused is kept. When
   they resume, once everyone has consented again, recording continues.
4. If transcription drops out — a lost connection, a service failure — the
   software records the stretch that was lost once transcription works again.
5. Anyone following along, such as the staff member's own screen, sees each
   change as it happens.
6. When the conversation ends, the staff member stops. Once the last sentence
   is in, the transcript closes, and nothing more is added after that.

## How the parts work together

These parts are for transcribing speech. A video call is transcribed from its
audio, and a conversation through a sign language interpreter from the
interpreter's speech. A typed conversation, such as a chat, needs none of
them: the software adds its lines to the transcript directly, under a profile
with no service.

### The parts, for transcribing speech

```mermaid
%%{init: {"layout": "elk"}}%%
flowchart LR
  subgraph browser [Browser]
    app[App] -- "sessions API:<br/>start, pause, resume, stop" --> session[Session]
    session -. "the session's events" .-> app
    session -- "adapter API:<br/>start, pause, stop" --> adapter[Session adapter]
    adapter -. "the session's events" .-> session
  end
  subgraph server [Server]
    transcript[Transcript]
    issuer[Credential service]
  end
  session -- transcripts API --> transcript
  transcript -. "the transcript's events" .-> session
  adapter -. "the session's events:<br/>finished lines, gaps" .-> transcript
  adapter -- "adapter API:<br/>a credential" --> issuer
  adapter -- "audio out" --> service[(Service)]
  service -- "text back" --> adapter
```

The app talks to one thing, the session. The session adapter is the session's
implementation for one transcription service: the session tells it to start,
pause and stop, and it reports what happens by publishing the session's own
events, which the session, the app and the transcript follow — the app
hears the same events whoever publishes them. That's a
[running adapter](../../blueprint-core/docs/concepts/adapters.md#a-running-adapter). Whether the
adapter streams to a vendor directly, to a server the organization runs in front of
one, or to a model in the page is its own business; the session and the app
can't tell.

| Part | API | Defined in | What it does |
|---|---|---|---|
| App | — | — | The software in the browser: the staff member's screen. It calls the session's actions — start, pause, resume, stop — through the [client generated from the contracts](../../blueprint-cli/docs/api-clients.md), and follows the session's events ([Decision 16](decisions/transcription-0016-the-apps-actions-go-in-and-the-adapter.md)). |
| Session | sessions API | `transcription-sessions-openapi.yaml`; its actions, events and reactions in `transcription-sessions-state-machine.yaml` | Keeps track of the connection. Its actions start the transcript, call the transcripts API to pause and resume, and start, pause and stop its adapter; it follows what the adapter publishes, and closes the transcript when the adapter has ended. Usually kept in the page by routing. |
| Session adapter | adapter API: `startStream`, `pauseStream`, `stopStream` | `transcription-sessions-adapter-openapi.yaml` | Code for one transcription service, running in the page: it gets a credential when its service takes one, captures and streams the audio, turns the service's results into lines, reconnects after a drop, renews its credential, and publishes the session's events — `connected`, `line_updated`, `line_finished`, `disconnected`, `failed`, `ended` — with `publishEvent`. One per service: Amazon Transcribe, Deepgram, Google behind a server the organization runs, a model in the page. |
| Credential service | adapter API: `requestCredentials` | `transcription-sessions-adapter-openapi.yaml` | Holds the service's secret, so it runs on a server: it answers the adapter's `requestCredentials` with where to connect and a credential that lasts minutes, after checking the staff member is signed in ([Decision 11](decisions/transcription-0011-the-adapter-asks-the-credential-service-how-to.md)). Once the adapter connects, it's out of the picture until a renewal or a reconnect. |
| Transcript | transcripts API | `transcription-transcripts-openapi.yaml`; its actions, events and reactions in `transcription-transcripts-state-machine.yaml` | Keeps the transcript and its rules. It follows the session's `line_finished` and the gap on `connected`, and keeps each line once ([Decision 17](decisions/transcription-0017-a-line-in-progress-is-tied-to-its.md)). Sends every change as an event. |
| Service | service's API | The vendor's documentation, such as [Amazon Transcribe streaming](https://docs.aws.amazon.com/transcribe/latest/dg/streaming.html) | Turns speech into text: Amazon Transcribe, Deepgram, Whisper, a model the organization runs. |

All the blueprint's files are in this package's `contracts/`.

Audio goes from the page to the service, or the server the adapter streams to,
and never through the blueprint. Lines in progress are events nothing keeps;
only finished lines are kept. The secret never reaches the page. Every diagram
below starts with the staff member signed in; how they sign in is part of the
security model in [Identity & Access](../../blueprint-core/docs/concepts/identity-access.md), and
the credential service checks it before it issues a credential.

The contracts define every part but the adapter's own code: the transcript,
the session, the interfaces of the session adapter and the credential service, and routing,
which decides where each part runs. The mock runs the session and the
transcript, and stands in for the adapter with
[stubs](../../blueprint-mock-server/docs/mock-server.md#http-stubs): canned
responses registered for a test. The harness's two
transcription scenarios, in
`blueprint-harness/contracts/scenarios/`, play the app's and the adapter's
parts through every step, each checked against the contracts: a spoken
conversation (`transcription.arazzo.yaml`) and a chat
(`transcription-chat.arazzo.yaml`). Each has a main path and its other
situations: pausing, a dropped connection, what's rejected and the rest. The
shape is a general one, for any live stream from the browser to a vendor:
[Browser-to-Vendor Stream](../../blueprint-core/docs/concepts/browser-vendor-stream.md) says when
it fits and why each part is there.

### Where each part runs: routing

The transcription domain's parts run in two places: the page and the server.
Routing is what makes that possible. The contracts are the same everywhere; routing is per-environment
configuration that says which domain, API or operation is answered where, so
no contract has to say where it runs.

- **The session runs in the page.** It's designed to: it keeps track of one
  browser tab's connection and doesn't outlive the tab
  ([Decision 14](decisions/transcription-0014-the-sessions-states-follow-webrtcs-named-to-match.md)).
- **So does the adapter:** `startStream`, `pauseStream` and
  `stopStream` are answered in the page, by the adapter for the session's
  service.
- **Everything that's kept runs on the server:** the transcript and its
  events, and the credential service, which holds the secret.
- **The adapter's events go where the transcript is.** The adapter publishes
  with the platform's `publishEvent`, an operation routed like any other: to
  the deployment's event log when the transcript is on the server, where the
  transcript follows them. Publishing from a browser brings checks of its own,
  in [events from outside the server](../../blueprint-core/docs/concepts/inter-domain-communication.md#events-from-outside-the-server),
  and [where the event bus runs](../../blueprint-core/docs/concepts/inter-domain-communication.md#where-the-event-bus-runs)
  says why the contract doesn't fix it.
- **One routing entry does most of it:** route the transcription domain to the
  server, except the session's API and the adapter's streaming operations,
  which stay in the page. The session's actions call the transcript's
  operations by their ids, so routing carries those calls to the server too.
- **A demo with no backend** keeps everything in the page: the mock serves the
  session and the transcript, the adapter's and the credential service's operations are
  answered by a routing `handler` in the page or by HTTP stubs, and the events
  never leave the browser.

The [mock guide's routing section](../../blueprint-mock-server/docs/mock-server.md#routing-to-a-real-service)
has the configuration.

**An adapter to start from.** The blueprint's test contract set has one,
[`packages/blueprint-harness/adapters/whisper.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/adapters/whisper.js),
which transcribes in the page with Whisper, with no service or account. With
[`whisper-model.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/adapters/whisper-model.js)
beside it, it's a whole adapter, to copy into a site or to start from when
writing one for another service. This package's `whisper` profile, in
`transcription-transcripts-config.yaml`, names Whisper as its service, and an
environment's routing sends a session under it to the adapter:

```yaml
# environments/dev-browser/routing.yaml
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: whisper }
    handler: ../../adapters/whisper.js
```

The adapter loads the Whisper library from jsDelivr and its model from Hugging
Face. The [Explorer](../../blueprint-explorer/docs/guides/explorer-portal.md#routing) bundles
an environment's adapters into its portal.

The diagrams below show the parts in both places.

In the diagrams, a solid arrow is a request and a dotted one its answer. A
dotted, open-headed arrow is an event, sent to whoever follows along; a solid,
open-headed one is a frame on an open connection. Neither is answered. An
arrow ending in an x is a connection closing.

Arrows are labeled with what the contracts name them: a request to the session
with its action, a request anywhere else with its operation, and an event with
its name. The session's events are `transcription.session.<event>`,
written here by their last part, whether the session or its adapter publishes
them; the transcript's are written in full. An event goes to everyone who
follows it, and the diagrams draw only the followers that act on it. Arrows to
and from the service, and the audio, describe what passes, since those aren't
the blueprint's.

### Starting and connecting

```mermaid
sequenceDiagram
    box The staff member's browser
        participant App
        participant Session
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Issuer as Credential service
    participant Service

    Note over App: Everyone whose consent is required has consented
    App->>Session: create, with consentGiven
    Session-->>App: The session
    Note over App: Follows the session's events from here
    App->>Session: start
    Session->>Server: createTranscript, with consentGiven, unless the session names one
    Session->>Server: getTranscriptionProfile
    Note over Session: The profile's service, model<br/>and languages go to the adapter
    Session->>Adapter: startStream
    Adapter-->>Session: Accepted
    Session--)App: connecting
    Adapter->>Issuer: requestCredentials
    Note over Issuer: Makes a credential<br/>with the secret it holds
    Issuer-->>Adapter: Where to connect, and a credential
    Adapter->>Service: Open the connection
    Adapter--)Session: connected
```

`connected` moves the session to `connected`. The app hears it too: it's the
session's event, whoever published it.

### Each line spoken

```mermaid
sequenceDiagram
    box The staff member's browser
        participant App
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Service

    loop While connected
        Adapter-)Service: Audio
    end
    Service-)Adapter: Text so far
    Adapter--)App: line_updated, with its key
    Note over App: Shown, and nothing is kept
    Service-)Adapter: The finished text
    Adapter--)App: line_finished, with its key
    Adapter--)Server: line_finished, with its key
    Note over Server: addTranscriptEntry, once<br/>for the session and the key
    Server--)App: transcription.transcript_entry.created
```

`line_finished` says the adapter finished the line; the entry's `created` event
says the transcript kept it ([who publishes an event](../../blueprint-core/docs/concepts/inter-domain-communication.md#who-publishes-an-event)).
The entry's event names the `line_finished` it came from as its cause, in
`causationid`, the CloudEvents correlation extension the blueprint's events
carry, so a consumer that saw the line can find the entry it became.

### Going off the record

```mermaid
sequenceDiagram
    box The staff member's browser
        participant App
        participant Session
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Service

    Note over App: The staff member pauses
    App->>Session: pause
    Session->>Adapter: pauseStream
    Adapter-)Service: The end of the audio
    Session->>Server: pauseTranscript
    Note over Server: Keeps the pause, and refuses<br/>a line that starts during it
    Session--)App: paused
    Service-)Adapter: The last text
    Adapter--)Server: line_finished, for each
    Note over Server: Kept if it started before the pause
    Adapter--xService: The connection closes
    Note over App: The staff member resumes,<br/>once everyone has consented again
    App->>Session: resume, with consentGiven
    Session->>Server: resumeTranscript, with consentGiven
    Session->>Server: getTranscript, getTranscriptionProfile
    Session->>Adapter: startStream
    Session--)App: connecting
    Note over Adapter,Service: Starts again, as in starting and connecting
    Adapter--)Session: connected
```

No audio leaves the page while the transcript is paused ([Decision 15](decisions/transcription-0015-going-off-the-record-stops-the-audio.md)).

### When someone else pauses or closes the transcript

```mermaid
sequenceDiagram
    box The staff member's browser
        participant App
        participant Session
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Service

    Note over Server: Someone else pauses the transcript,<br/>or it closes when idle
    Server--)Session: transcription.transcript.paused, or .closed
    Session->>Adapter: pauseStream, or stopStream
    Session--)App: paused, or closed
    Adapter-)Service: The end of the audio
    Service-)Adapter: The last text
    Adapter--)Server: line_finished, for each
    Note over Server: Kept if it started before the pause,<br/>and not at all after closing
    Adapter--xService: The connection closes
```

The session follows its transcript, so the page stops sending audio whoever
paused or closed it. It follows even when its adapter can't be reached, since
the transcript has already changed. Only the app resumes: it's what the staff
member uses.

### When the connection drops

```mermaid
sequenceDiagram
    box The staff member's browser
        participant Session
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Issuer as Credential service
    participant Service

    Service--xAdapter: The connection closes
    Adapter--)Session: disconnected
    Adapter->>Issuer: requestCredentials
    Issuer-->>Adapter: Where to connect, and a new credential
    Adapter->>Service: Open the connection again
    Adapter--)Session: connected, with the stretch lost as its gap
    Adapter--)Server: connected, with the gap
    Note over Server: addTranscriptEntry, a gap
```

The adapter reconnects on its own; the session only follows. If it can't
connect again after a few tries, the adapter publishes `failed`, and the
session is `failed`; the transcript stays open.

### Renewing the credential

```mermaid
sequenceDiagram
    box The staff member's browser
        participant Adapter as Session adapter
    end
    participant Issuer as Credential service
    participant Service

    Note over Adapter: Before the credential runs out
    Adapter->>Issuer: requestCredentials
    Issuer-->>Adapter: A new credential
    Adapter-)Service: The new credential, on the open connection
```

Only for a service that takes a new credential during a connection. It's the
adapter's own business: the session isn't involved, and nothing is published.

### Stopping

```mermaid
sequenceDiagram
    box The staff member's browser
        participant App
        participant Session
        participant Adapter as Session adapter
    end
    participant Server as Transcript
    participant Service

    Note over App: The staff member stops
    App->>Session: stop
    Session->>Adapter: stopStream
    Session--)App: stopping
    Adapter-)Service: The end of the audio
    Service-)Adapter: The last text
    Adapter--)Server: line_finished, for each
    Adapter--xService: The connection closes
    Adapter--)Session: ended
    Session->>Server: closeTranscript
    Session--)App: closed
```

Every event the adapter publishes carries the session's id as its partition
key, so the transcript has the last line before `ended` closes it.

## Entity model

### Transcript

The record of one conversation.

- **What it records** — the conversation it belongs to, such as an interview,
  and what kind of thing that is. A transcript is reused across kinds of
  conversation — in a support center, first calls, follow-ups and escalations
  — so it names its subject rather than belonging to one.
- **What produced it** — the profile it was started under, which names the
  transcription service; the software that wrote it; and the service's model.
  Two transcripts made a month apart by the same service can differ because
  the service changed its model, and anyone judging a transcript's accuracy
  needs to know which produced it. A typed conversation is started under a
  profile with no service.
- **When it started and closed** — by the software's clock, the same clock
  every time on its entries uses, so every comparison is between times from one
  clock.
- **When it was last heard from** — when its last line or gap ended, by the
  software's clock. A transcript closed for being idle closes at that time.
- **Status** — recording, paused or closed. See the lifecycle below.

A transcript is refused when its profile does not exist, or when the profile
names a service and the transcript does not say which model.

**Consent.** Starting a transcript, and resuming one, states that everyone
whose consent is required has consented to recording: `consentGiven: true`,
refused with `422` without it. The software applies the policy that governs
it, one-party or all-party consent; the API can't check consent, only take the
software's word, so it takes it explicitly every time, and no integration can
skip it by accident.
The statement isn't kept on the transcript (`writeOnly`): the transcript's
created event and each resumed event are the record that it was stated, by
whom and when. When someone withdraws consent, the staff member pauses; every
resume states consent again. A transcription
session passes it on when it starts a new transcript and when it resumes.

### Profile

The organization's choice of how to transcribe a kind of conversation.

- **The transcription service**, or none, for a chat or typed notes.
- **The languages** the conversation may be in. One fixes the language; several
  let the service tell which is being spoken, for an interview that moves
  between them. With none, the service detects the language itself, which not
  every service can do.

A deployment's configuration seeds the profiles. After that, they are added and
changed through the API, and never deleted, so every transcript's profile still
exists. Each change is recorded with what it changed from, so what a profile said
when any transcript started can be looked up. Settings that depend on the
software's own equipment — the audio format, which channel carries which
speaker — are the software's to choose, not the profile's.

### Entry

One period of the conversation, in a timeline under the transcript. Every entry
has a start and an end, so one ordering and one set of rules cover every kind.

- **Kind** — a line, a gap or a pause. The three mean different things to
  someone relying on the record: a line is something said or typed; a gap is a
  stretch lost by accident, where the record is incomplete; a pause is a
  stretch off the record by choice, where nothing is missing.
- **Started and ended** — when the period began and ended. A pause still going
  on has no end yet.
- **Text** (lines) — what was said or typed.
- **Speaker** (lines) — who said it, as a role: `staff`, `client` or
  `unknown` unless the contract set replaces the list, so a support center can
  say agent and customer.
- **The service's speaker label** (lines) — with one microphone in a room, a
  transcription service labels speakers "speaker 0" and "speaker 1", and
  something has to map those to people. Keeping the service's own label lets a
  wrong mapping be corrected later.
- **Confidence** (spoken lines) — how sure the service was, for anyone weighing a
  line as evidence.
- **Language** (lines) — the language the line was transcribed in, as the service
  reported it. People move between languages within a conversation, so each line
  says its own rather than the speaker or the transcript; anything that
  translates a line, or cites one, needs to know.
- **Cause** (gaps) — why nothing was captured, as far as the software knows:
  the connection, the service, the software, or unknown. It shows how
  reliable a transcript is.

## Transcript lifecycle

| State | Description |
|---|---|
| Recording | The conversation is on the record; lines are accepted. |
| Paused | The conversation is off the record, usually because the other person asked. Nothing said now is kept. |
| Closed | The conversation has ended. Terminal. |

A transcript starts recording. Pausing moves it to paused and begins a pause in
its timeline; resuming returns it to recording and ends that pause. Closing, from
either state, ends it — and ends a pause still open.

What a transcript accepts follows from the lifecycle:

| The software | The transcript |
|---|---|
| Adds a line said while recording | Keeps it — even if it arrives after a pause began |
| Adds a line said while paused, or after closing | Refuses it |
| Adds a line that ends before it starts | Refuses it |
| Records a lost stretch that overlaps a pause | Refuses it: the pause already accounts for that time |
| Sends the same line again on a retry | Keeps one |
| Sends lines out of order | Lists them in the order they were said |
| Changes an entry once written | Refuses it. Only the lifecycle ends a pause |
| Never closes — the browser closed, the machine crashed | Closes it, when its profile sets an idle timeout: within one to two idle timeouts after the last line or gap, dated to that last activity |

A refusal names the rule that did not hold.

## Domain events

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `transcription.transcript.created` | A conversation began being recorded | Starting a transcript | The staff member's screen; anything that will read the transcript |
| `transcription.transcript.paused` | The conversation went off the record | Pausing | The staff member's screen; audit |
| `transcription.transcript.resumed` | It is back on the record | Resuming | The staff member's screen; audit |
| `transcription.transcript.closed` | The record is complete, so work that needs the whole conversation can begin | Closing | Fact extraction and suggestions |
| `transcription.transcript_entry.created` | A line, a lost stretch or a pause was added | Adding an entry, or pausing | The staff member's screen; anything reading the conversation live |
| `transcription.transcript_entry.updated` | A pause ended | Resuming, or closing while paused | The staff member's screen |
| `transcription.transcript.updated` / `.deleted` | What a transcript records was corrected, or it was removed | Updating or deleting it | Audit |
| `transcription.transcription_profile.created` | A profile was added through the API | Adding a profile | Audit |
| `transcription.transcription_profile.updated` | A profile changed; records each change with what it changed from | Changing a profile | Audit; anyone asking what a transcript was started under |

The session's events are `transcription.session.<event>`. The
session publishes some itself; its adapter publishes the rest
([Decision 16](decisions/transcription-0016-the-apps-actions-go-in-and-the-adapter.md)),
and the session follows those.

| Event | Published by | What it says | Followed by |
|---|---|---|---|
| `connecting` | The session, on `start` or `resume` | The adapter is getting a credential and opening the connection | The app |
| `connected` | The adapter | The connection is open; any stretch nothing was captured in before it, as `gap` | The session; the transcript, which keeps the gap; the app |
| `disconnected` | The adapter | The connection dropped, and the adapter is trying again | The session; the app |
| `failed` | The adapter | It gave up connecting or reconnecting; the transcript is still open | The session; the app |
| `line_updated` | The adapter | A line in progress, with its key. Not kept | The app |
| `line_finished` | The adapter | A finished line, with its key | The transcript, which keeps it once; the app |
| `paused` | The session, on `pause` or following its transcript | Off the record | The app |
| `stopping` | The session, on `stop` | The adapter is sending the end of the audio | The app |
| `ended` | The adapter, after `stopStream` | The last line is published and the connection closed | The session, which closes the transcript |
| `closed` | The session | The session is done and the transcript closed | The app |

## Contract artifacts

All in this package's `contracts/`.

| Artifact | File |
|---|---|
| API — transcripts, their entries, and profiles | `transcription-transcripts-openapi.yaml` |
| Lifecycle and the rules for entries | `transcription-transcripts-state-machine.yaml` |
| API — the session, usually kept in the page by routing (Decisions 14 to 17) | `transcription-sessions-openapi.yaml` |
| The session's lifecycle: its actions, the events its adapter publishes, and what it follows | `transcription-sessions-state-machine.yaml` |
| Events | Generated by the build for each API, as `transcription-events-asyncapi.yaml` for transcription's own and `transcription-sessions-events-asyncapi.yaml` for the sessions API declared within it, from the APIs and the state machines' `emits:` |
| Transcription services, including `whisper` and `none` | `transcription-transcripts-registry-transcription-services.yaml` |
| The session adapter: the streaming operations the session calls, and the credential the credential service issues (Decisions 11 and 16) | `transcription-sessions-adapter-openapi.yaml` |
| What the session adapter sends: the session's events, each a reference to its generated channel | `transcription-sessions-adapter-asyncapi.yaml` |
| Profiles a deployment starts with | `transcription-transcripts-config.yaml`, validated by `transcription-transcripts-config-schema.yaml` |
| What a transcript can record, filled by whoever uses it | `transcription-registry-transcript-subjects.yaml`, empty |
| What people call actions, fields, values, states and services, for an app to show | `transcription-annotations.yaml` |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [A context of its own](decisions/transcription-0001-a-context-of-its-own.md) | Transcription is a package of its own, which a contract set depends on |
| 2 | [Live transcription is not a request-and-answer adapter call](decisions/transcription-0002-live-transcription-is-not-a-data-exchange-call.md) | Its own resource; recordings transcribed after the fact can still use an adapter call |
| 3 | [Audio never passes through the blueprint](decisions/transcription-0003-audio-never-passes-through-the-blueprint.md) | The software streams audio to the service; the blueprint receives finished lines |
| 4 | [One timeline of entries](decisions/transcription-0004-one-timeline-of-entries.md) | Lines, lost stretches and pauses in one ordered list |
| 5 | [An entry is judged by when it started](decisions/transcription-0005-an-entry-is-judged-by-when-it-started.md) | Not by when it arrives |
| 6 | [One clock: the software's](decisions/transcription-0006-one-clock-the-softwares.md) | Every time on a transcript comes from the software |
| 7 | [Entries do not change](decisions/transcription-0007-entries-do-not-change.md) | Only the lifecycle ends a pause |
| 8 | [A retry is recognized by a key](decisions/transcription-0008-a-retry-is-recognized-by-a-key.md) | The software sends the same key when it retries |
| 9 | [A dropped connection is a gap, not an event](decisions/transcription-0009-a-dropped-connection-is-a-gap-not-an.md) | The record shows what was lost, whatever caused it |
| 10 | [A transcript names its profile; the profile's history is the record](decisions/transcription-0010-a-transcript-names-its-profile-the-profiles-history.md) | Profiles change through the API, and their change events say what each said when |
| 11 | [The adapter asks the credential service how to stream, in one shape for every service](decisions/transcription-0011-the-adapter-asks-the-credential-service-how-to.md) | Where to connect, a short-lived credential and the settings to send, named as OAuth names a token response |
| 12 | [A service a browser can't reach gets an adapter of its own](decisions/transcription-0012-a-service-a-browser-cant-reach-gets-an.md) | Google, a self-hosted model, or any service the organization fronts itself; how the adapter reaches it is the adapter's business |
| 13 | [Superseded: the relay contract's messages](decisions/transcription-0013-superseded-the-relay-contracts-messages.md) | Replaced by Decision 12 |
| 14 | [The session's states follow WebRTC's, named to match its actions](decisions/transcription-0014-the-sessions-states-follow-webrtcs-named-to-match.md) | `created`, `connecting`, `connected`, `disconnected`, `paused`, `stopping`, `closed` and `failed`; a state shares its word with the action or event that leads to it |
| 15 | [Going off the record stops the audio](decisions/transcription-0015-going-off-the-record-stops-the-audio.md) | Pausing stops the adapter first, and resuming starts it again |
| 16 | [The app's actions go in, and the adapter reports by publishing the session's events](decisions/transcription-0016-the-apps-actions-go-in-and-the-adapter.md) | The session's API is start, pause, resume and stop; the session and the transcript follow what the adapter publishes |
| 17 | [A line in progress is tied to its finished line by the adapter's key](decisions/transcription-0017-a-line-in-progress-is-tied-to-its.md) | The transcript keeps a finished line once, by the session and the key, with an id from the server |

## Customization

### Baseline constraints

What an overlay must not change, and why:

| Element | Reason | Decision |
|---|---|---|
| Entries judged by when they started | Without it, speech said off the record can be kept, or speech said on it dropped | [Decision 5](decisions/transcription-0005-an-entry-is-judged-by-when-it-started.md) |
| One clock for every time | Comparing two clocks keeps or drops lines by the difference between them | [Decision 6](decisions/transcription-0006-one-clock-the-softwares.md) |
| Entries do not change | The record could otherwise be rewritten after the fact | [Decision 7](decisions/transcription-0007-entries-do-not-change.md) |
| What produced a transcript is recorded | The only way to judge a transcript's accuracy later | [Entity model](#transcript) |

### What a transcript records

The kinds of record a transcript can be of, such as an interview, are the
`transcript-subjects` registry, which this package leaves empty. The set, or
any package it uses, adds entries, each naming a resource or outside the
contracts. The package's README shows how.

### Speaker roles

The roles a line can name are a list the contract set replaces, so a support
center can say agent and customer, and a hiring team interviewer and
candidate.

### Transcription services

The services a transcript can name are a registry a contract set extends with
its own entries.

### Profiles

A contract set chooses its profiles by overlaying the configuration this package
provides, and adds or changes them through the API. A deploy adds only the
profiles not already there, so a change made through the API is kept.

A profile also sets how long a recording transcript may go without activity
before it closes itself. A profile that sets none leaves its transcripts open
until they are closed; the profiles this package provides set 30 minutes.

### Playground settings

The package's conversation demo, which the Explorer's
[playground](../../blueprint-explorer/docs/guides/explorer-portal.md#playground)
runs, takes optional settings, under `packages` in the set's `blueprint.yaml`.
Validation checks them against the `settingsSchema` in the package's
[`blueprint.yaml`](../blueprint.yaml):

```yaml
packages:
  '@codeforamerica/contracts-transcription':
    playground:
      spoken: 7a1e0c2d-0000-4000-8000-0000000000b1   # the profile a spoken conversation runs under; the first with a service by default
      typed: 7a1e0c2d-0000-4000-8000-0000000000b3    # the profile a typed one runs under; the first with none by default
      sample: samples/conversation.m4a               # optional audio, relative to blueprint.yaml
```

- **`playground.spoken`** is the id of the profile a spoken conversation runs
  under. Without it, it's the first profile with a transcription service.
- **`playground.typed`** is the id of the profile a typed conversation runs
  under. Without it, it's the first profile with no service.
- **`playground.sample`** is an audio file of a conversation, relative to the
  set's `blueprint.yaml`, offered beside the microphone for a spoken
  conversation and picked to start with. The playground gives it to the demo
  as a `data:` URL.

## Out of scope

- **The session adapter's code** — signing in to the service, streaming audio,
  reconnecting, and turning the service's results into lines are the
  adapter's; issuing a credential with the service's secret is the
  credential service's. The contracts say what each must do and publish.
- **Capturing audio** — the microphone or the call window, which a browser grants
  only to the page.
- **Storing audio** — the blueprint keeps the record, not the recording.
- **Lines still being revised** — published by the adapter for the staff
  member's screen, never stored.
- **Transcribing a recording after the fact** — a request-and-answer [adapter](../../blueprint-core/docs/concepts/adapters.md) call (Decision 2).

## Capability coverage

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Live transcription of a conversation | Contact-center and meeting platforms transcribe calls as they happen | contract defined — the record and its rules, the session, and the adapter's interface; an example adapter, for Whisper in the page, in this repository's test set |
| Short-lived credentials for streaming | Services issue temporary tokens or signed URLs so a browser never holds the key | contract defined — the credential service's interface, in one shape for every service; this repository's test set has only a stand-in behind sign-in |
| A service a browser can't reach | Speech services that take only gRPC, or a model run in-house | contract defined — an adapter for the service, streaming to a server the organization runs in front of it; no such adapter in this repository |
| Telling speakers apart | Transcription services label speakers or channels | partial — each line keeps the service's label and a role mapped from it |
| Going off the record | Recording controls pause and resume | partial — pauses are kept in the timeline and enforced |
| Removing sensitive details from the text | Many services can redact personal information | gap |
| Closing an abandoned transcript | — | built — after the profile's idle timeout |

## References

- [Browser-to-Vendor Stream](../../blueprint-core/docs/concepts/browser-vendor-stream.md) — the general shape the session and its adapter follow
- [Adapter Pattern](../../blueprint-core/docs/concepts/adapters.md#a-running-adapter) — the running adapter the session adapter is
- [Inter-Domain Communication](../../blueprint-core/docs/concepts/inter-domain-communication.md#who-publishes-an-event) — who publishes an event, events from outside the server, and where the event bus runs
- [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md) — contract artifacts and the adapter pattern
- [Timers](../../blueprint-core/docs/concepts/timers.md) — the timers closing an abandoned transcript uses
- [IETF Idempotency-Key HTTP header draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)
- [Amazon Transcribe streaming](https://docs.aws.amazon.com/transcribe/latest/dg/streaming.html)
