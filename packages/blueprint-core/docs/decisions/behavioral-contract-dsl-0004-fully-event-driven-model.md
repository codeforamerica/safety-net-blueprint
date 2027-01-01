---
description: "No special-cased `onCreate:`, `onUpdate:`, or `onTimer:` triggers. All machine reactions — including creation, field changes, and timer callbacks — are expressed as named event subscriptions."
status: accepted
---

# Fully event-driven model

## Context and Problem Statement

Whether all machine reactions — object creation, field changes, and timer callbacks — should be expressed as named event subscriptions, eliminating the special-cased `onCreate:`, `onUpdate:`, and `onTimer:` trigger types.

The alternative is three distinct trigger categories alongside the event subscriptions: `onCreate:` for creation-time side effects, `onUpdate:` for field-change reactions, and `onTimer:` for time-based transitions. These would be framework-special-cased hooks, not events, and the event subscriptions would handle cross-domain events separately. With the blueprint spanning multiple domains, this split model gives the execution layer two parallel mechanisms for "something happened, run these steps" — a `triggers:` block for internal lifecycle events and an event subscription block for cross-domain events.

## Decision Drivers

- Creation, field changes, and timer callbacks are all "something happened" signals. They differ only in their source. Treating them differently at the DSL level requires authors to learn two parallel models.
- In an event-driven system, internal lifecycle events (task created, task updated) are domain events like any other. Emitting `workflow.task.created` when a task is created, then subscribing to it in the same machine, is consistent with how cross-domain events already work — and it means the creation side effects are traceable in the event log.
- Temporal, AWS Step Functions, and Azure Durable Functions all use event subscriptions rather than framework hooks for lifecycle reactions. Treating `onCreate:` as an implicit framework hook has no industry equivalent at the workflow engine level.
- An `onUpdate:` hook requires the framework to track which fields changed. In the event-driven model, the domain emits `workflow.task.updated` with a list of changed fields, and the subscriber filters with a CEL condition — a pattern that composes with the standard event model rather than requiring a special field-watch mechanism.
- Having no `triggers:` block means every machine reaction — regardless of source — appears in the `on:` section. A reader sees the full reactive behavior of a machine in one place. See [Decision 5](behavioral-contract-dsl-0005-timer-as-event.md) for the timer-specific consequence of this choice.

## Considered Options

- **(A)** A `triggers:` block separate from the event subscriptions — simpler to read for creation/update cases, but maintains two parallel models and hides lifecycle reactions from the event log
- **(B) ✓** Fully event-driven — `onCreate:`, `onUpdate:`, and `onTimer:` become named event subscriptions in `on:`; all machine reactions visible in one place

## Decision Outcome

Chosen option: B.

Fully event-driven (B). There is no `triggers:` block. Creation side effects are a subscription to the domain's own creation event (e.g., `workflow.task.created`). Field-change reactions are a subscription to the domain's update event (e.g., `workflow.task.updated`) with a CEL condition filtering on changed fields. Time-based transitions use the timer-as-event pattern (Decision 5).

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
