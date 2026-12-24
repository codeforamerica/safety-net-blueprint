---
description: "The record shows what was lost, whatever caused it"
status: accepted
---

# A dropped connection is a gap, not an event

## Context and Problem Statement

Whether a dropped connection loses anything depends on
the software — one that buffers audio and sends the backlog loses nothing —
so what the record notes decides what a reader can rely on.

## Decision Drivers

- What matters to anyone relying on the transcript is whether it is complete.
- The software learns where a lost stretch ends only once transcription works
  again.

## Considered Options

- **(A)** Record each connection change.
- **(B) ✓** Record the outcome: a lost stretch, with both times, once
  transcription comes back or the transcript closes, whatever caused it. A
  "reconnecting" notice on the staff member's screen comes from the software.

## Decision Outcome

Chosen option: B.

## More Information

From [transcription](../transcription.md).
