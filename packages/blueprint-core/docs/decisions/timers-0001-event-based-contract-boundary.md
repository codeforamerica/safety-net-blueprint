---
description: "Timer requests and cancellations are domain events, keeping the timer service decoupled from the runtime and consistent with the fully event-driven model."
status: accepted
---

# Event-based contract boundary

## Context and Problem Statement

Whether the timer service is invoked by a REST API call or a domain event, and what that means for how decoupled the state machine execution model is from the timer implementation.

## Decision Drivers

- The state machine execution model is fully event-driven — every trigger (creation, field change, external event, timer) arrives as a named event. A REST API for timer requests would require a different invocation path for timers alone, breaking the consistency of the execution model.
- Major scheduling infrastructure (AWS EventBridge, Azure Service Bus, Google Cloud Pub/Sub) supports event-triggered scheduling. An event-based boundary lets states bridge to whichever backend they use without exposing implementation details to the blueprint.
- Cancellation can be expressed as an event (`platform.timer.cancelled`), keeping the model event-driven throughout rather than requiring a separate REST DELETE.

## Considered Options

- **(A)** REST API — `POST /timers` and `DELETE /timers/{timerId}`. Familiar and directly debuggable, but inconsistent with the event-driven execution model.
- **(B) ✓** Event-based — `platform.timer.requested` and `platform.timer.cancelled`. Consistent with the fully event-driven model; states bridge to their scheduling backend of choice.

## Decision Outcome

Chosen option: B.

## More Information

From [timers](../concepts/timers.md).
