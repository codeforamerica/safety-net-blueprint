---
description: "The parts of transcription, where each runs, and how they connect."
---

# Transcription's parts and where they run

Transcribing a spoken conversation takes six parts. Some run in the staff
member's browser and some on your server, so the audio goes straight from the
browser to the speech service, and the service's secret stays on your server.
A video call is transcribed from its audio, and a conversation through a sign
language interpreter from the interpreter's speech. A typed chat uses only the
app and the transcript.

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
  adapter -- "audio out" --> service[(Speech service)]
  service -- "text back" --> adapter
```

| Part | Runs in | What it does |
|---|---|---|
| App | Browser | The staff member's screen. Starts, pauses, resumes and stops the session through the [client generated from the contracts](../../../blueprint-cli/docs/api-clients.md), and shows the session's events. |
| Session | Browser | Tracks one conversation's connection, and ends with the browser tab. Starts the transcript, tells the adapter to start, pause and stop, and closes the transcript once the adapter has ended. |
| Session adapter | Browser | Connects the session to one speech service: gets a credential, sends the audio, turns the results into lines, reconnects after a drop, and publishes the session's events. There's one for each speech service. |
| Credential service | Server | Holds the speech service's secret. Gives a signed-in staff member's adapter a credential that lasts a few minutes, and where to connect. |
| Transcript | Server | Saves each line and gap once, enforces the transcript's rules, and sends an event for every change. |
| Speech service | Outside, or in the browser | Turns speech into text, such as Amazon Transcribe, Deepgram, a model your organization runs, or Whisper running in the browser. |

The contracts define every part except the adapter's own code.

## Why it's split this way

- **Audio never passes through your server.** The adapter sends it straight
  to the speech service, or to a server you run in front of one.
- **The secret never reaches the browser.** The credential service keeps it,
  and checks that the staff member is signed in
  ([Identity and Access](../../../blueprint-core/docs/concepts/identity-access.md))
  before it gives out a credential.
- **Everything saved is on the server:** the transcript and its events.
- **The adapter publishes events from the browser,** which needs extra checks
  ([Events from outside the server](../../../blueprint-core/docs/concepts/inter-domain-communication.md#events-from-outside-the-server)).

## Where each part runs

The contracts don't say where a part runs. Each environment's routing does
([Routing](../../../blueprint-mock-server/docs/mock-server.md#routing-to-a-real-service)).
Most deployments need one routing entry: the transcription domain goes to the
server, except the session's API and the adapter's calls, which stay in the
browser. The session calls the transcript's operations by their ids, so
routing sends those calls to the server too. A demo with no server, such as this site, runs every part in the
browser, on the mock server: a copy of the APIs that runs in the page.

## References

- [Browser-to-Vendor Stream](../../../blueprint-core/docs/concepts/browser-vendor-stream.md): the general design the session and its adapter follow, for any live stream from a browser to a vendor
- [Adapter Pattern](../../../blueprint-core/docs/concepts/adapters.md#a-running-adapter): the session adapter is a running adapter
- [Inter-Domain Communication](../../../blueprint-core/docs/concepts/inter-domain-communication.md#who-publishes-an-event): who publishes an event, events from outside the server, and where the event bus runs
- [Contract-Driven Architecture](../../../blueprint-core/docs/concepts/contract-driven-architecture.md): contract artifacts and the adapter pattern
- [Timers](../../../blueprint-core/docs/concepts/timers.md): the timers used to close an abandoned transcript
- [Amazon Transcribe streaming](https://docs.aws.amazon.com/transcribe/latest/dg/streaming.html)
