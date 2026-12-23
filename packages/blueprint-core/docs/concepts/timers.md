---
description: "How a state machine asks for an event later, such as a deadline, and what the state's timer service does."
---

# Timers

This document is the architecture reference for the timer service — a blueprint-defined contract boundary that delivers time-based event callbacks. Platforms compared: AWS EventBridge Scheduler, Google Cloud Tasks, Azure Durable Functions, Quartz/Spring, Temporal.

## Overview

The timer service accepts timer requests and fires callback events when timers expire. The events it answers are the platform domain's, and every contract set gets them from the framework; the service that answers them is not — each state implements it using their infrastructure of choice. A domain state machine emits a timer request with a deterministic ID, a fire time, and the callback event to deliver; the service fires that event when the time comes. The timer service is a dumb relay: it passes the caller-specified callback event through unchanged and adds only the original timer ID to the payload.

## What the timer service does

1. A domain object reaches a state or transition that requires a time-based follow-up — for example, a task created but not completed within the regulatory processing deadline.
2. The state machine emits a timer request specifying a deterministic ID, when to fire, and what event to deliver when the timer expires.
3. The timer service registers the timer using the ID as the cancellation key. A duplicate request with the same ID is treated as a no-op — the existing timer is not replaced.
4. When the timer expires, the timer service emits the callback event exactly as specified in the original request. It passes the caller-provided data through unchanged and adds the original timer ID to the payload.
5. The domain state machine receives the callback event by name, exactly as it receives any other domain event, and runs the associated steps.
6. If the object is resolved before the timer fires — the task is completed, the application is withdrawn — the state machine emits a cancellation event referencing the same timer ID. The timer service cancels the pending timer; if the timer has already fired, the cancellation is a no-op.

## Event contract

The two events are the platform domain's, and the framework provides them to every contract set, so a state machine can ask for a timer whatever domains its set includes.

### Request a timer

```
Event: platform.timer.requested
```

| Field | Type | Description |
|---|---|---|
| `timerId` | string | Deterministic identifier for this timer. See [Decision 2](../decisions/timers-0002-predictable-timer-ids.md). |
| `fireAfter` | ISO 8601 duration | How long to wait before firing the callback (e.g., `PT72H`, `P30D`). Mutually exclusive with `fireAt`. |
| `fireAt` | ISO 8601 timestamp | Absolute time to fire the callback. Use when the fire time is a known deadline stored on the object. Mutually exclusive with `fireAfter`. |
| `fireOffset` | ISO 8601 duration (negative) | Adjustment applied to `fireAt`. Used to fire before the target time — e.g., `-PT48H` fires 48 hours before the `fireAt` timestamp. Only valid when `fireAt` is set. |
| `calendarType` | string | Optional. `business` counts only business days when evaluating `fireAfter`. When omitted, calendar days are used. |
| `callback.event` | string | CloudEvents type of the event to fire when the timer expires. See [Decision 3](../decisions/timers-0003-timer-types-as-named-domain-events.md). |
| `callback.data` | object | Data payload to include in the callback event. Passed through unchanged; `timerId` is added by the timer service. |

### Cancel a timer

```
Event: platform.timer.cancelled
```

| Field | Type | Description |
|---|---|---|
| `timerId` | string | The timer to cancel. If the timer has already fired or does not exist, this is a no-op. |

### Callback delivery

The timer service emits the caller-specified callback event when the timer expires. It passes `callback.data` through unchanged and adds `timerId` to the payload. No other fields are added or derived. The receiving machine subscribes to the callback event by name, exactly as it subscribes to any other domain event.

The callback payload schema is `TimerCallbackEvent` in `schemas/events-schema.yaml`. The only guaranteed field is `timerId`; any additional fields come from `callback.data` in the original request.

## Declaring timers in state machines

Domain state machine files declare their timer types in a `timers:` section at the machine level. Each entry has a short identifier — the full event name is `{domain}.{resource}.{id}`, like every other event the resource sends. This makes each timer type a named domain event declared alongside the state machine that uses it.

```yaml
timers:
  - id: snap_deadline
    description: 30-calendar-day SNAP processing deadline
  - id: interview_reminder
    description: Interview reminder sent 48 hours before the scheduled interview
```

The state machine subscribes to each timer event by its full name:

```yaml
on:
  - type: intake.application.snap_deadline
    steps:
      - call: {POST: intake/applications/$this.subject/auto-deny, requestBody: {payload: {reason: snap_deadline_exceeded}}}
```

A step schedules a timer by emitting `platform.timer.requested`, and cancels one by emitting `platform.timer.cancelled` with the same ID. The framework provides both events to every contract set, so this works in any project:

```yaml
- emit:
    type: platform.timer.requested
    data:
      timerId: "intake.snap_deadline.{$object.id}"
      fireAfter: P30D
      calendarType: calendar
      callback: {event: intake.application.snap_deadline, data: {}}
- emit:
    type: platform.timer.cancelled
    data: {timerId: "intake.snap_deadline.{$object.id}"}
```

The safety-net contracts also offer `requestTimer` and `cancelTimer` procedures that emit these events — see [Shared procedures](#shared-procedures).

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Event-based contract boundary](../decisions/timers-0001-event-based-contract-boundary.md) | Timer requests and cancellations are domain events, keeping the timer service decoupled from the runtime and consistent with the fully event-driven model. |
| 2 | [Predictable timer IDs](../decisions/timers-0002-predictable-timer-ids.md) | Timer IDs are deterministic in `domain.timerType.objectId` format, making cancellation idempotent and timer behavior testable without inspecting event logs. |
| 3 | [Timer types as named domain events](../decisions/timers-0003-timer-types-as-named-domain-events.md) | Each timer type is a named domain event. The timer service is a pure relay — it passes the caller-specified callback event through unchanged and does not derive or infer timer types. |

---

## Implementation guidance

States implement the timer service using their infrastructure of choice:

| Infrastructure | Approach |
|---|---|
| AWS EventBridge Scheduler | Create a one-time schedule with `timerId` as the schedule name. Target an EventBridge bus with the callback event type and payload. Cancel by deleting the schedule by name. |
| Quartz / Spring | Schedule a one-time job with `timerId` as the job key. Store the callback event type and payload in the JobDataMap. Fire the callback event from the job. Cancel by unscheduling the job key. |
| Azure Durable Functions | Use durable timers. Store the callback specification in orchestration state. Cancel using the instance ID derived from `timerId`. |
| Cron / database | Store pending timers with fire time, callback event type, and callback payload. A polling job queries for due timers, fires the callback events, and marks them as fired. Cancellation deletes the row. |

The timer service must be idempotent for timer requests with the same `timerId` — a duplicate request must not create a second timer.

## Shared procedures

The framework ships two procedures in its `domains/platform/platform-state-machine.yaml`, which every state machine has without naming that file:

- `requestTimer` — emits `platform.timer.requested` with the full timer structure
- `cancelTimer` — emits `platform.timer.cancelled`

Domain and machine-level procedures with the same id override the framework's.

## References

- [Behavioral Contract DSL — Timer design](behavioral-contract-dsl.md#timer-design)
- [ISO 8601 Duration format](https://en.wikipedia.org/wiki/ISO_8601#Durations)
- [CloudEvents specification](https://cloudevents.io/)
- The framework's `domains/platform/platform-timers-asyncapi.yaml` — the `platform.timer.requested` and `platform.timer.cancelled` channels, which every contract set gets from the framework
- The framework's `defs/events.yaml` — `TimerRequestedEvent`, `TimerCancelledEvent`, `TimerCallbackEvent`
- `platform-state-machine.yaml` in the safety-net contracts — `requestTimer`, `cancelTimer` shared procedures
