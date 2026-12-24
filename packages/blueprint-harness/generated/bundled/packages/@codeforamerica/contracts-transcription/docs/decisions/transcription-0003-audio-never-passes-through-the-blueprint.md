---
description: "The software streams audio to the service; the blueprint receives finished lines"
status: accepted
---

# Audio never passes through the blueprint

## Context and Problem Statement

Turning speech into text happens at a transcription
service, so whether the audio travels through the blueprint on its way there
decides what the blueprint has to understand.

## Decision Drivers

- Services design for the browser connecting directly: Amazon Transcribe
  documents streaming from a browser with temporary credentials, and ElevenLabs
  issues single-use tokens so a browser can connect to its service.
- Relaying audio adds delay and cost, and would put each service's protocol
  inside a vendor-neutral system.
- What the people relying on the record need is the record, not the audio.

## Considered Options

- **(A)** The software sends audio to the blueprint, which relays it to the
  service and writes the lines itself.
- **(B) ✓** The software streams audio straight to the service and adds each
  finished line to the transcript. An organization that wants audio kept off staff
  machines runs a service that implements the transcript contract and
  transcribes on its side.

## Decision Outcome

Chosen option: B.

Only finished lines reach the blueprint's server. Lines still
being revised are events nothing keeps: the staff member's screen follows them
as the adapter publishes them
([Decision 16](transcription-0016-the-apps-actions-go-in-and-the-adapter.md)).
Only finished lines, because:

- A line in progress is revised, often several times a second, and its text is
  the least reliable there is. Keeping it would fill the record with words the
  service later corrected.
- Some lines never finish: the connection drops, the service drops a fragment,
  the conversation goes off the record mid-sentence. Kept, they'd be text
  nobody confirmed, left for something to clean up.
- Whatever reads the transcript, such as analysis and the suggestions that cite
  lines, should see only what was finally heard, without waiting for or
  filtering out drafts.
- Entries don't change ([Decision 7](transcription-0007-entries-do-not-change.md)), and a
  stored, checked write for every revision would cost far more than one per
  sentence.

How a line in progress is tied to the finished line it becomes is
[Decision 17](transcription-0017-a-line-in-progress-is-tied-to-its.md).

## More Information

From [transcription](../transcription.md).
