---
description: "Timer IDs are deterministic in `domain.timerType.objectId` format, making cancellation idempotent and timer behavior testable without inspecting event logs."
status: accepted
---

# Predictable timer IDs

## Context and Problem Statement

Whether timer IDs are random (UUID-based) or deterministic, and what format they follow.

## Decision Drivers

- Random UUIDs require the caller to store and track the timer ID after registration in order to cancel or test it. Deterministic IDs can be reconstructed from known values — the domain, timer type, and object ID — without any storage.
- Deterministic IDs make cancellation safe to call idempotently: the state machine can cancel a timer without knowing whether it was ever registered. This matters during state machine retries or replay.
- Testing timer behavior requires knowing the timer ID to set up stubs. Deterministic IDs are constructable from the object ID, which test authors already know. UUID-based IDs require inspecting event logs to find the ID first.
- The format `domain.timerType.objectId` (e.g., `workflow.creation_deadline.task-123`) encodes context directly in the ID, making logs readable without additional lookup.

## Considered Options

- **(A)** UUID-based IDs — simple to generate, but not reconstructible; cancellation and testing require ID storage.
- **(B) ✓** Deterministic IDs in `domain.timerType.objectId` format — constructable from known values, idempotent cancellation, testable without log inspection.

## Decision Outcome

Chosen option: B.

## More Information

From [timers](../concepts/timers.md).
