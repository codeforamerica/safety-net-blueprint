---
description: "Pausing stops the adapter first, and resuming starts it again"
status: accepted
---

# Going off the record stops the audio

## Context and Problem Statement

A paused transcript refuses any line that starts
while paused ([Decision 5](transcription-0005-an-entry-is-judged-by-when-it-started.md)),
so nothing said off the record is kept. But the adapter could still be sending
the audio to the transcription service. Whether "off the record" also means the
service doesn't hear it decides what pausing has to do to the connection.

## Decision Drivers

- Someone who asks to go off the record expects not to be heard, not only not
  to be written down. A vendor that receives the audio may keep or log it,
  whatever the blueprint does with the text.
- Services close a connection that goes quiet: Amazon Transcribe after 15
  seconds without audio, Deepgram after 10 unless sent a keepalive. A pause
  can last much longer.
- The contracts have to work the same with every service, so an app doesn't
  depend on which vendor an organization chose. Keeping a quiet connection open is
  done differently by each vendor; disconnecting and connecting again is the
  same for all of them.
- The adapter already knows how to start: it gets a credential and connects
  ([Decision 11](transcription-0011-the-adapter-asks-the-credential-service-how-to.md)).

## Considered Options

- **(A)** Stay connected and stop sending audio. No new state, but every
  service needs keeping alive in its own way, and nothing in the record shows
  the audio stopped.
- **(B) ✓** Disconnect when the transcript is paused, and connect again when it
  resumes. The session gets a `paused` state, distinct from `disconnected`
  because nothing tries to reconnect.

## Decision Outcome

Chosen option: B.

No audio leaves the page while the transcript is paused, with any
service. The session's `pause` calls the adapter's `pauseStream` before it
pauses the transcript, so the audio stops before the record says it did; the
adapter closes the connection, and may still publish a line it already
finished, which the transcript keeps if it started before the pause. `resume`
resumes the transcript and calls `startStream` again: the adapter starts as it
did the first time, with a new credential. Resuming takes as long as
connecting, about a second.

## More Information

**Scope:** This decides pausing for transcription, where a new connection
loses nothing. A vendor that holds the conversation itself, such as a voice
agent that remembers the call, would lose it by reconnecting. The
browser-to-vendor stream pattern lets that case stay connected while paused,
sending no audio and keeping the session paused, so nothing is heard and the
record still shows the pause. Transcription never takes that exception.

From [transcription](../transcription.md).
