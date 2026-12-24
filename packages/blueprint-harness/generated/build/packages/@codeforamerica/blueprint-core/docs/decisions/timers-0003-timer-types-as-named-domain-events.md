---
description: "Each timer type is a named domain event. The timer service is a pure relay — it passes the caller-specified callback event through unchanged and does not derive or infer timer types."
status: accepted
---

# Timer types as named domain events

## Context and Problem Statement

Whether each timer type is a separate named domain event (subscribed to directly by name), or whether all timer callbacks arrive on a single generic event that machines dispatch on a `timerType` field — and whether `timerType` is supplied by the caller or derived by the timer service.

## Decision Drivers

- AWS EventBridge Scheduler, Google Cloud Tasks, Azure Durable Functions, Quartz/Spring, and Temporal all implement pure pass-through for timer callbacks. The caller specifies exactly what to fire or deliver when the timer expires; the scheduler relays it unchanged. No major platform derives a type field from the timer ID or adds metadata beyond what the caller requested.
- A single generic event with a `timerType` field requires every machine that handles timers to implement a dispatch step. Named events eliminate this boilerplate — each event subscription handles exactly one timer type, the same way every other event subscription works.
- Named events make the catalog explicit: each timer type is a declared event, not an unnamed field value. This is consistent with how all other machine event subscriptions work and makes state machine contracts self-documenting.
- When timer types are separate named events, each domain declares its own timers in the state machine `timers:` section. The event name follows the convention `{domain}.{resource}.{id}`, avoiding collisions across domains and resources.

## Considered Options

- **(A)** Single generic event (`scheduler.timer.fired`) with a `timerType` field — fewer catalog entries, but requires dispatch logic in every machine and a non-standard field added by the timer service.
- **(B) ✓** Named events per timer type — each timer type is a named domain event, the timer service is a pure relay, and subscriptions are per-type with no dispatch step needed.

## Decision Outcome

Chosen option: B.

Named events per timer type (B). The timer service passes the caller-specified callback event name through unchanged. It does not derive, infer, or annotate any type information from the timer ID. This is consistent with how AWS EventBridge Scheduler, Google Cloud Tasks, Azure Durable Functions, and Quartz all work.

## More Information

From [timers](../concepts/timers.md).
