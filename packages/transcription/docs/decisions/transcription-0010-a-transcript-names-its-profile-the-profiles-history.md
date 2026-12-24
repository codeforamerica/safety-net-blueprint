---
description: "Profiles change through the API, and their change events say what each said when"
status: accepted
---

# A transcript names its profile; the profile's history is the record

## Context and Problem Statement

A transcript has to say what produced it for as long
as it is kept, while the profiles it is started under change — an organization moves a
profile to another service, or adds a language.

## Decision Drivers

- An old transcript pointing at a profile that has since changed must not appear
  to have been produced by the profile's current service.
- A configuration file changes by deploy, which records nothing a transcript
  can be tied to; a change made through the API is recorded, with what it
  changed from.
- Software should not have to send what the server already knows.

## Considered Options

- **(A)** The software sends the service on every transcript, and profiles only
  guide it. Duplicated, and nothing records which profile a transcript ran under.
- **(B)** The server copies the profile's service onto each transcript. Survives
  any later change, but records one setting rather than the profile.
- **(C)** Versioned profiles, each version never changed. A complete record, but
  only while nobody edits a published version — which nothing could prevent —
  and every old version is kept forever.
- **(D) ✓** Profiles are managed through the API and never deleted. A
  transcript names only its profile; the profile's change events say what it
  said at any moment. Finding what a past transcript ran under is a lookup in
  those events — cheap for one transcript, though not a filter across many. If
  reporting by service is needed, the service can be copied onto transcripts
  then (B), without breaking anything.

## Decision Outcome

Chosen option: D.

## More Information

From [transcription](../transcription.md).
