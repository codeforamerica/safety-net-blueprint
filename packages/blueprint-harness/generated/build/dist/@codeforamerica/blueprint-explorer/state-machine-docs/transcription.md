# Transcription State Machine

Domain: `transcription` | API: [transcription-sessions-openapi.yaml](../../../contracts/packages/@codeforamerica/contracts-transcription/transcription-sessions-openapi.yaml), [transcription-transcripts-openapi.yaml](../../../contracts/packages/@codeforamerica/contracts-transcription/transcription-transcripts-openapi.yaml) | State machine: [transcription-sessions-state-machine.yaml](../../../contracts/transcription-sessions-state-machine.yaml)

---

## Session

### Actions

- **start** — Start streaming. A new transcript is started, unless the session names one to carry on.
  - Transition: `created` → `connecting`
  - sets `startedById`
  - If `has(object.transcriptId)`:
    - `getTranscript`
    - `getTranscriptionProfile`
    - `startStream`
  - Else:
    - `createTranscript`
    - sets `transcriptId`
    - `getTranscriptionProfile`
    - `startStream`
  - Emit: `transcription.session.connecting`
- **pause** — Take the conversation off the record. The transcript keeps the pause; the adapter closes the connection.
  - Transition: `connected` → `paused`
  - `pauseStream`
  - `pauseTranscript`
  - Emit: `transcription.session.paused`
- **resume** — Put the conversation back on the record, once everyone the state requires has consented again, and start the adapter streaming again. From created, a new session carries on a paused transcript.
  - Transition: `created`/`paused` → `connecting`
  - sets `startedById`
  - `resumeTranscript`
  - `getTranscript`
  - `getTranscriptionProfile`
  - `startStream`
  - Emit: `transcription.session.connecting`
- **stop** — Finish. The adapter sends the end of the audio and publishes the last text, then ended, which closes the transcript.
  - Transition: `connecting`/`connected`/`paused`/`disconnected` → `stopping`
  - `stopStream`
  - Emit: `transcription.session.stopping`

### Event subscriptions

- **`transcription.session.connected`**
- **`transcription.session.disconnected`**
- **`transcription.session.failed`**
- **`transcription.session.ended`**
  - `closeTranscript`
  - Emits `transcription.session.closed`
- **`transcription.transcript.paused`**
  - `pauseStream`
  - Emits `transcription.session.paused`
- **`transcription.transcript.closed`**
  - `stopStream`
  - Emits `transcription.session.closed`

---

## Transcript

### Actions

- **pause** — Take the conversation off the record, at the time the client says.
  - Transition: `recording` → `paused`
  - `POST transcription/transcripts/$object.id/entries`
  - Emit: `transcription.transcript.paused`
    - Subscribed by: [Transcription/Session](transcription.md#session)
- **resume** — Put the conversation back on the record, at the time the client says, once everyone the state requires has consented again. Already recording, nothing changes.
  - Transition: `paused`/`recording` → `recording`
  - If `openPause is not null`:
    - `PATCH transcription/transcripts/$object.id/entries/$openPause.id`
    - Ask the scheduler for an idle check after the profile's idleTimeout, if it sets one.
    - Emit: `transcription.transcript.resumed`
- **close** — End the transcript, at the time the client says. A pause still open ends then too.
  - Transition: `recording`/`paused` → `closed`
  - sets `closedAt`
  - If `openPause is not null`:
    - `PATCH transcription/transcripts/$object.id/entries/$openPause.id`
  - Cancel the idle check of a transcript that was closed. One that already fired is closing it, and the cancel does nothing.
  - Emit: `transcription.transcript.closed`
    - Subscribed by: [Transcription/Session](transcription.md#session)

### Event subscriptions

- **`transcription.transcript.created`**
  - Ask the scheduler for an idle check after the profile's idleTimeout, if it sets one.
- **`transcription.transcript_entry.created`**
  - If `this.data.kind is not "pause"`:
    - `PATCH transcription/transcripts/$this.data.transcriptId`
- **`transcription.session.line_finished`**
  - Look up: session
  - If `this.data.transcriptId is not session.transcriptId`:
  - `addTranscriptEntry`
- **`transcription.session.connected`**
  - Look up: session
  - If `this.data.transcriptId is not session.transcriptId`:
  - If `has(this.data.gap)`:
    - `addTranscriptEntry`
- **`transcription.transcript.idle_check`**
  - Look up: newActivity
  - If `newActivity is not null`:
    - Ask the scheduler for an idle check after the profile's idleTimeout, if it sets one.
  - Else:
    - If `has(object.lastActivityAt)`:
      - `POST transcription/transcripts/$object.id/close`
    - Else:
      - `POST transcription/transcripts/$object.id/close`
