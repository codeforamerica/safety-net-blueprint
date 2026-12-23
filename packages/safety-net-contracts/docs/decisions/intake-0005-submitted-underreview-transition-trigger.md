---
description: "Intake subscribes to `task.claimed` — one caseworker action triggers both domains."
status: accepted
---

# submitted → under_review transition trigger

## Context and Problem Statement

In the blueprint, workflow and intake are separate domains. When a caseworker claims the intake review task, two things should happen: the workflow task moves to in-progress, and the application transitions from `submitted` to `under_review`. Because they're separate domains, this doesn't happen automatically — either the caseworker (or the UI) makes two calls, or intake subscribes to the workflow event and transitions itself. The decision is whether the `submitted → under_review` transition requires an explicit intake API call or is driven by intake reacting to `workflow.task.claimed`.

## Decision Drivers

- All major vendors handle this within a single system — the cross-domain question doesn't arise. The blueprint separates them.
- Subscribing to `task.claimed` is not tight coupling — intake still owns the transition; the event is the trigger, consistent with [Decision 4](intake-0004-intake-phase-end-lifecycle-state.md)

## Considered Options

- **(A)** Explicit intake action — caseworker calls the intake domain API to open the application; intake owns the state change; requires an extra step
- **(B)** ✓ Intake subscribes to `task.claimed` — intake reacts to the workflow event and transitions the application to `under_review`; one caseworker action; consistent with the event-driven pattern established in [the audit trail pattern](../../../blueprint-core/docs/concepts/inter-domain-communication.md#audit-trail-pattern)

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
