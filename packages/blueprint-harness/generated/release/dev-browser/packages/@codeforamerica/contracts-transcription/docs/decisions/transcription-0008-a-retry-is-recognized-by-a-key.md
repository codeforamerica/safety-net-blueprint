---
description: "The software sends the same key when it retries"
status: accepted
---

# A retry is recognized by a key

## Context and Problem Statement

Software whose connection drops before it hears
back sends a line again, so how a repeat is recognized decides whether the
transcript gets the line twice.

## Decision Drivers

- Payment and cloud APIs recognize retries by a key the client sends with each
  request, the same on every retry; an internet standard for it is in draft.
- Every other record in the blueprint gets its identifier from the server.
- Two people can start speaking at the same instant, so a line's start time
  does not identify it.

## Considered Options

- **(A)** The software chooses each entry's identifier.
- **(B) ✓** The software gives each line a key, and the same key when it
  sends the line again; the transcript keeps the line once for the session
  and that key.
- **(C)** A line's start time and speaker together.

## Decision Outcome

Chosen option: B.

## More Information

From [transcription](../transcription.md).
