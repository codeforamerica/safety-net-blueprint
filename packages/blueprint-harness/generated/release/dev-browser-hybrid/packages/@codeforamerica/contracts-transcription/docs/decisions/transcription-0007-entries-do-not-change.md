---
description: "Only the lifecycle ends a pause"
status: accepted
---

# Entries do not change

## Context and Problem Statement

Whether an entry is accepted depends on the pauses
already in the timeline, so whether entries can be edited decides whether the
record can be rewritten after the fact.

## Decision Drivers

- Editing a past pause would change which lines should have been kept.
- A pause has to be given its end when the transcript resumes.

## Considered Options

- **(A)** Entries editable by whoever can add them.
- **(B) ✓** Nothing about an entry changes but a pause's end, written only by
  resuming or closing. The rule allowing it names the system as the only actor.
- **(C)** A pause written once, complete, on resume. No edits at all, but the
  timeline would not show a pause while it is happening.

## Decision Outcome

Chosen option: B.

### Consequences

a contract set that renames its roles must keep one for the
system, or validation refuses the transcript's lifecycle.

## More Information

From [transcription](../transcription.md).
