---
description: "Its own resource; recordings transcribed after the fact can still use an adapter call"
status: accepted
---

# Live transcription is not a request-and-answer adapter call

## Context and Problem Statement

An [adapter](../../../blueprint-core/docs/concepts/adapters.md) already models
calls to outside services, so whether a live transcript is one of those calls
decides whether it gets a resource and lifecycle of its own.

## Decision Drivers

- An adapter call is a request and one answer: the blueprint submits it, the
  adapter performs it, one result comes back.
- A live transcript is started by a staff member, written by their transcription software,
  and grows line by line for an hour, with pauses and lost stretches the call
  lifecycle has no place for.
- Transcribing a recording after the fact — an uploaded call or meeting — is a
  request and one answer.

## Considered Options

- **(A)** An adapter call left open for the whole conversation, with a
  lifecycle unlike any other call's.
- **(B) ✓** A resource of its own. A recording transcribed after the fact can
  still be an adapter call whose result fills a transcript, so live and
  after-the-fact transcription end in the same record by two routes.

## Decision Outcome

Chosen option: B.

## More Information

From [transcription](../transcription.md).
