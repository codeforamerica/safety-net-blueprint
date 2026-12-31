---
description: "Timers are requested and delivered as events. Predictable timer IDs are required. The timer service contract defines the event boundary."
status: accepted
---

# Timer-as-event

## Context and Problem Statement

How to handle time-based triggers without a special-cased `onTimer:` trigger type — keeping the event model internally consistent. This is a direct consequence of [Decision 4](behavioral-contract-dsl-0004-fully-event-driven-model.md).

Time-based triggers appear in SLA enforcement (SNAP 30-day processing deadline, Medicaid 45-day deadline, interview scheduling reminders). A special-cased `onTimer:` trigger type would break the event-driven model.

## Decision Drivers

- The timer-as-event pattern — emit a scheduling request, receive a callback event when it fires — is used by Temporal, AWS Step Functions (wait states), and Azure Durable Functions. It is a well-established pattern in event-driven systems.
- Cancellation is expressible as a cancellation event, keeping the model event-driven throughout.
- The timer service is a contract boundary, not a blueprint-owned domain. States implement it using their infrastructure of choice, keeping the blueprint runtime-agnostic.

## Considered Options

- **(A)** An `onTimer:` trigger type — simpler to read for common cases, but breaks event-driven consistency and is not cancellable without additional special-casing
- **(B) ✓** Timer-as-event — `platform.timer.requested` and a named callback event per timer type; timer service is a state-implemented contract boundary and pure relay

## Decision Outcome

Chosen option: B.

Timer-as-event (B). All triggers are events — timer callbacks follow the same subscription model as every other machine reaction. Each timer type is a named domain event declared in the state machine `timers:` section. Predictable timer IDs are a required convention. See [Timers](../concepts/timers.md) for the full event contract and timer event naming.

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
