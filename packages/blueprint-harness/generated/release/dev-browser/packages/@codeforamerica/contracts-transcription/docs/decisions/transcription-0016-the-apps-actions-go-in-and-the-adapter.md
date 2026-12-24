---
description: "The session's API is start, pause, resume and stop; the session and the transcript follow what the adapter publishes"
status: accepted
---

# The app's actions go in, and the adapter reports by publishing the session's events

## Context and Problem Statement

Two kinds of thing reach the session. The app says
what the staff member wants: start, pause, resume, stop. The adapter says
what happened: the connection opened or dropped, a line in progress, a
finished line, it gave up, it's done. How each reaches the session decides
what the session's API is and who can tell what happened.

## Decision Drivers

- An API is for its consumers. The app decides when to start, pause, resume
  and stop. Nobody decides that a connection opens or a line is heard; it
  happens, and something reports it.
- The adapter isn't an outside client of the session. It's how the session
  does its work for one service, its implementation
  ([a running adapter](../../../blueprint-core/docs/concepts/adapters.md#a-running-adapter)).
- Whoever follows along — the page, another tab, the transcript — needs every
  report as an event either way.
- Only the owner of a record can say what happened to it. "The adapter
  finished a line" is the adapter's fact; "the transcript kept it" is the
  transcript's ([who publishes an event](../../../blueprint-core/docs/concepts/inter-domain-communication.md#who-publishes-an-event)).
- Checks still apply to events. A state machine follows an event under `on:`
  only from the states its transition names, so a `connected` after the
  session closed changes nothing; the transcript judges each line by its own
  rules.
- One interface for every adapter, whatever its service, keeps the contracts
  vendor-neutral.

## Considered Options

- **(A)** What changes the session's state goes in as an action; the rest,
  such as a line in progress, are events the adapter publishes. Two ways in
  for reports, decided by what each does to the session rather than by who
  says it.
- **(B)** Everything the adapter reports goes in as an action on the session
  — `connect`, `disconnect`, `update-line`, `add-line`, `fail`, `close` —
  each sending an event, and the session writes each finished line to the
  transcript. The session's API then lists operations no app should call, the
  adapter looks like an outside client of the thing it implements, and the
  session's `line_added` claims an outcome that's the transcript's to say.
- **(C) ✓** The app calls the session's actions; the session calls its
  adapter's operations; the adapter reports only by publishing the session's
  events, which the session follows; the transcript follows the finished
  lines and gaps and keeps them.

## Decision Outcome

Chosen option: C.

The session's API is `start`, `pause`, `resume` and `stop`. The
session calls its adapter's `startStream`, `pauseStream` and `stopStream`,
which answer at once (`202`) and work on after. The adapter publishes the
session's events with `publishEvent`, each with the session's id as its
subject and partition key, so one session's events stay in order. The
adapter runs in the browser of the caller who started or resumed the session,
so it publishes as them. `start` and `resume` record that caller as
`startedById`, and the session and the transcript ignore an adapter event
whose `authid` is anyone else's.

| What happens | Who | How | State | What else follows |
|---|---|---|---|---|
| Start | The app | `start` | `created` → `connecting` | The session starts the transcript unless it names one to carry on, reads its profile, then calls `startStream` |
| The connection is open | The adapter | `connected` | `connecting` or `disconnected` → `connected` | With a `gap`, the transcript keeps the stretch that was lost ([Decision 9](transcription-0009-a-dropped-connection-is-a-gap-not-an.md)) |
| The connection dropped | The adapter | `disconnected` | `connected` → `disconnected` | The adapter reconnects on its own |
| Gave up | The adapter | `failed` | `connecting` or `disconnected` → `failed` | The transcript stays open |
| A line in progress | The adapter | `line_updated` | No change | Nothing is kept; the page shows it |
| A finished line | The adapter | `line_finished` | No change | The transcript keeps it once ([Decision 17](transcription-0017-a-line-in-progress-is-tied-to-its.md)) |
| Pause | The app | `pause` | `connected` → `paused` | The session calls `pauseStream`, then `pauseTranscript` |
| Resume | The app | `resume` | `created` or `paused` → `connecting` | The session calls `resumeTranscript`, then `startStream` |
| Stop | The app | `stop` | `connecting`, `connected`, `paused` or `disconnected` → `stopping` | The session calls `stopStream` |
| Done | The adapter | `ended` | `stopping` → `closed` | The session calls `closeTranscript`, at the time `ended` gives |

The session also follows its transcript: when someone else pauses or closes
it, or it closes when idle, the session goes to `paused` or `closed` and calls
`pauseStream` or `stopStream`. It follows even when the adapter can't be
reached, since the transcript has already changed.

Why the transcript starts with `start`, not when the session is created: a
machine can guard its own create but not run steps in it, and a reaction to
the session's `created` event would answer before the transcript existed. An
action's steps run in order, so the transcript exists before the adapter
starts. A session can also name an existing transcript when it's created, to
carry on after one failed; `start` then skips starting one, and passes the
transcript's `lastActivityAt`, so the adapter reports the stretch since then
as a gap on its first `connected`. If the engine later lets a create run
steps, the transcript can start with the session, and nothing an app sends or
gets changes.

Why there's no `close` action: only the adapter knows when the last text is
in, so its `ended` closes the transcript. Why `stop` always leads to
`stopping`: one action for the app, whatever the connection is doing. With no
connection open, while paused or disconnected, the adapter publishes `ended`
at once.

When the transcript is on a server and the session in the page, the
adapter's events reach it through the platform's `publishEvent`, routed to the
deployment's event log. Publishing from a browser needs the checks in
[events from outside the server](../../../blueprint-core/docs/concepts/inter-domain-communication.md#events-from-outside-the-server):
who may publish each event type, and for which session.

## More Information

From [transcription](../transcription.md).
