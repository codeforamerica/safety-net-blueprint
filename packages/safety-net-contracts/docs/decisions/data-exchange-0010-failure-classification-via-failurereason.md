---
description: "`call.failed` event carries a `failureReason` field so calling domains can distinguish retriable from non-retriable failures"
status: accepted
---

# Failure classification via failureReason

## Context and Problem Statement

Whether to distinguish between types of call failures so calling domains can react appropriately.

## Decision Drivers

- A single `failed` state conflates connection errors (potentially retriable), service errors (potentially retriable), and authentication errors (not retriable without operational intervention).
- Calling domains need to know whether to retry, escalate, or proceed without the data — the appropriate response differs by failure type.
- `failureReason` in the event payload keeps the lifecycle simple (one `failed` state) while giving consumers the context they need.

## Considered Options

- **(A)** Single `failed` state with no sub-classification — calling domains treat all failures identically
- **(B)** `failureReason` on the ExternalServiceCall resource — queryable but duplicates what is in the event
- **(C) ✓** `failureReason` in the `call.failed` event payload only — values: `connection_error`, `service_error`, `authentication_error`; resource stays lean

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
