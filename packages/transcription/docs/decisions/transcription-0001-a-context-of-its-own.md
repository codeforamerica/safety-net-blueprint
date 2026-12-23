---
description: "Transcription is a package of its own, which a contract set depends on"
status: accepted
---

# A context of its own

## Context and Problem Statement

A transcript has nothing specific to one program or
one kind of conversation in it, so where it is defined decides who can use it.

## Decision Drivers

- In a benefits program, interviews, calls on an existing case and fair
  hearings all produce conversations worth a record, across domains and across
  contract sets.
- Platform holds infrastructure every domain plugs into — the event log,
  registries. A transcript is something some domains use, with its own
  records, lifecycle and rules, the way scheduling and document management are.
- A contract set that never transcribes anything should carry none of it.
- The framework holds only the contracts for its own features, such as events,
  timers and registries ([Target architecture](../../../../docs/architecture/target-architecture.md),
  principle 5).
- A transcript is the record of a conversation, and so are notices and
  messages in a sense, but each is a different model with words of its own:
  recordings, lines and sessions here. One context name for both would give one
  word two meanings.

## Considered Options

- **(A)** In the domain of its first use — intake, in the safety net contracts. Another domain could not use it, and
  since intake belongs to one contract set, neither could another set.
- **(B)** In the framework's platform domain. Every contract set would get it,
  needed or not.
- **(C)** In the framework, in a `communication` domain a set opts into. The
  framework would then hold a domain's model, under a name other contract sets
  use for something else, such as notices.
- **(D) ✓** A package of its own, the `transcription` context, which a set
  includes by depending on it, as it does any other context. What a transcript
  records is a registry the package leaves empty, which whoever uses it fills.

## Decision Outcome

Chosen option: D.

## More Information

From [transcription](../transcription.md).
