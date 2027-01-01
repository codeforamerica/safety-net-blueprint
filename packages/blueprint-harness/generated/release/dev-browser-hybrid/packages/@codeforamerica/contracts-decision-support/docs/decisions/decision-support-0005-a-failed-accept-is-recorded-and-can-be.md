---
description: "Refused, and retried by a person until it expires"
status: accepted
---

# A failed accept is recorded and can be retried

## Context and Problem Statement

Between a suggestion being proposed and accepted, the
record can change, or the person may lack the permission, so what happens when
the change cannot be made decides whether a yes is ever lost.

## Decision Drivers

- Someone said yes; losing that silently loses work.
- Step Functions, Serverless Workflow and Arazzo all let a step fail to an
  alternative, with retry limits declared in the workflow; data exchange's
  automatic retries will need those limits. A person retrying does not.

## Considered Options

- **(A)** The accept fails and the suggestion stays proposed. Nothing records
  the attempt.
- **(B)** The suggestion is refused, with the attempt recorded, and a person
  can retry. After the attempts or time allowed, it fails, and anyone can
  subscribe to that. The limits are declared once and changed by overlay.
- **(C) ✓** The suggestion is refused, its `refused` event carrying the call
  and the error, and a person can retry until it expires. The suggestion keeps
  no list of attempts: its events are its history, read with
  `GET /platform/events?subject={id}`. Expiry already ends a suggestion nobody
  acts on, so a separate retry timeout and a limit on attempts add nothing yet.

## Decision Outcome

Chosen option: C.

## More Information

From [decision-support](../decision-support.md).
