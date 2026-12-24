---
description: "The transcript keeps a finished line once, by the session and the key, with an id from the server"
status: accepted
---

# A line in progress is tied to its finished line by the adapter's key

## Context and Problem Statement

The page shows a line as it's spoken, then replaces
it with the finished line. Each update to a line in progress has to say which
line it is, before the line is stored. Some services number their results;
ElevenLabs' lines in progress carry no id at all.

## Decision Drivers

- Every record in the blueprint gets its id from the server, and a retry is
  already recognized by a key the client sends
  ([Decision 8](transcription-0008-a-retry-is-recognized-by-a-key.md)).
- Only finished lines are kept, for the reasons in
  [Decision 3](transcription-0003-audio-never-passes-through-the-blueprint.md). A line
  in progress is an event nothing keeps.
- An event may be published again after a network error, so whatever keeps a
  line has to recognize it the second time.
- Most services give each result an id; Google's has none.

## Considered Options

- **(A)** The adapter chooses the entry's id. The one record whose id
  wouldn't come from the server; Decision 8 rejected it.
- **(B)** The transcript creates the entry at the first word, and the adapter
  updates it until the line is finished. One id throughout, and a line in
  progress would survive the page crashing. But the record fills with
  revisions the service later corrected; a line that never finishes leaves an
  entry for something to clean up; everything that listens sees unfinished
  lines; and every revision is a stored, checked write.
- **(C) ✓** The adapter gives each line a key. Every `line_updated` carries
  it, and so does the `line_finished`, so the page swaps one for the other.
  The transcript keeps the finished line with an Idempotency-Key made of the
  session's id and the key, so a line published twice is kept once.

## Decision Outcome

Chosen option: C.

The adapter uses the service's own result id as the key where
there is one, and makes one where there isn't. A
service's result id is unique only within one connection, so the adapter
makes it unique across reconnects and resumes, for example by putting the
connection's number in front. A line in progress is only an event; the entry
is created once, when the transcript keeps the finished line, with an id from
the server.

## More Information

From [transcription](../transcription.md).
