---
description: "How a state machine asks for an event later, such as a deadline, and what the timer service that sends it does."
---

# Timers

A timer lets a [state machine](behavioral-contract-dsl.md) ask for an
[event](inter-domain-communication.md) to be sent at a later time, such as a
deadline or a reminder, and react to it like any other event. The rules for
using timers are in the [timers pattern](../patterns/timers.md); this doc
describes the events and what the timer service does with them.

## Overview

The timer service takes timer requests and sends a callback event when each
timer is due. The events it answers belong to the
[platform](../platform.md), and every contract set gets them from the framework.
The service that answers them doesn't: you build it on whatever scheduling
infrastructure you use. A state machine sends a timer request with an id it
can work out again, a time to fire, and the callback event to send; the
service sends that event when the time comes. The service doesn't interpret
the callback: it sends the event the request named, with the data the request
gave, adding only the timer's id.

## What the timer service does

1. A record reaches a point that needs a follow-up later, such as a support
   ticket that must get a first response within a set time.
2. The state machine sends a timer request giving the timer's id, when to
   fire, and what event to send when it does.
3. The timer service registers the timer, keyed by its id. A second request
   with the same id, while the first is still waiting, replaces it: the newer
   request's time and callback apply.
4. When the timer is due, the timer service sends the callback event named in
   the request, with the request's data unchanged and the timer's id added.
5. The state machine receives the callback event by name, as it receives any
   other event, and runs the steps for it.
6. If the record is dealt with before the timer fires, such as the ticket
   being resolved, the state machine sends a cancellation with the same timer
   id. The timer service cancels the timer; if it has already fired, the
   cancellation does nothing.

On the [mock server](../../../blueprint-mock-server/docs/mock-server.md),
timers don't fire on their own: a test or scenario fires one with a
[timer stub](../../../blueprint-mock-server/docs/mock-server.md#timer-stubs),
so a deadline days away can be tested in a second.

## Event contract

The two events belong to the platform domain, and the framework provides them
to every contract set, so a state machine can ask for a timer whatever domains
its set includes. Their payloads are `TimerRequestedEvent`,
`TimerCancelledEvent` and `TimerCallbackEvent` in the framework's
`base-contracts/defs/events.yaml`, and their channels are in
`base-contracts/domains/platform/platform-timers-asyncapi.yaml`.

### Request a timer

```
Event: platform.timer.requested
```

| Field | Type | Description |
|---|---|---|
| `timerId` | string | Required. An id the caller can work out again, `{domain}.{timerType}.{objectId}`. See [predictable timer IDs](../decisions/timers-0002-predictable-timer-ids.md). |
| `fireAfter` | ISO 8601 duration | How long to wait before firing (e.g., `PT72H`, `P30D`). Use either this or `fireAt`. |
| `fireAt` | ISO 8601 timestamp | When to fire. Use when the deadline is stored on the record. Use either this or `fireAfter`. |
| `fireOffset` | ISO 8601 duration, may be negative | Adjusts `fireAt`, to fire before it: `-PT48H` fires 48 hours before `fireAt`. Only with `fireAt`. |
| `calendarType` | `calendar` or `business` | Optional. `business` counts only business days. Defaults to `calendar`. |
| `callback.event` | string | Required. The CloudEvents type of the event to send when the timer fires. See [timer types as named domain events](../decisions/timers-0003-timer-types-as-named-domain-events.md). |
| `callback.data` | object | Required. Data for the callback event, sent unchanged; the timer service adds `timerId`. |

The request's subject is the record the timer is for.

### Cancel a timer

```
Event: platform.timer.cancelled
```

| Field | Type | Description |
|---|---|---|
| `timerId` | string | The timer to cancel. If it has already fired or doesn't exist, nothing happens. |

### Callback delivery

When the timer fires, the timer service sends the event named in
`callback.event`, with `callback.data` unchanged and `timerId` added. Nothing
else is added. The callback carries the request's subject, the record the
timer is for, and its `causationid` is the id of the timer request event. The
state machine reacts to the callback event by name, as to any other event.

The callback's payload is `TimerCallbackEvent`. The only field it always has
is `timerId`; any others come from `callback.data` in the request.

## Declaring timers in state machines

A machine declares its timer types in a `timers:` section. Each entry has a
short id, and its event is `{domain}.{resource}.{id}`, named like every other
event the resource sends. Each timer type is then a named event, declared
beside the state machine that uses it:

```yaml
timers:
  - id: first_response_deadline
    description: Deadline for a first response on a newly opened ticket
```

The machine reacts to the timer's event by its full name in `on:`. In a
reaction, `$this` is the event being reacted to, so `$this.subject` is the
record the timer is for:

```yaml
on:
  - type: tickets.ticket.first_response_deadline
    steps:
      - call: {POST: tickets/tickets/$this.subject/escalate}
```

A step asks for a timer by calling the framework's `requestTimer` procedure,
and cancels one with `cancelTimer` and the same id:

```yaml
- call: requestTimer
  with:
    timerId: "tickets.first_response_deadline.{$object.id}"
    fireAfter: P2D
    calendarType: business
    callback: {event: tickets.ticket.first_response_deadline, data: {}}
- call: cancelTimer
  with: {timerId: "tickets.first_response_deadline.{$object.id}"}
```

## Shared procedures

The framework ships two procedures in its
`base-contracts/domains/platform/platform-state-machine.yaml`, which every
state machine has without naming that file:

- `requestTimer` sends `platform.timer.requested`, with the record as its
  subject. Its parameters are the request's fields: `timerId`, `callback`,
  `fireAfter`, `fireAt`, `fireOffset`, `calendarType`.
- `cancelTimer` sends `platform.timer.cancelled`. Its parameter is `timerId`.

A procedure with the same id in a domain or a machine overrides the
framework's.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Event-based contract boundary](../decisions/timers-0001-event-based-contract-boundary.md) | Timer requests and cancellations are events, so the timer service doesn't depend on the runtime, as with the rest of the event-driven model. |
| 2 | [Predictable timer IDs](../decisions/timers-0002-predictable-timer-ids.md) | Timer ids take the form `domain.timerType.objectId`, so canceling needs no lookup, asking twice keeps one timer, and timers can be tested without reading event logs. |
| 3 | [Timer types as named domain events](../decisions/timers-0003-timer-types-as-named-domain-events.md) | Each timer type is a named event. The timer service sends the callback event the caller named, unchanged; it doesn't work out timer types itself. |
| 4 | [Every state machine has the framework's procedures](../decisions/timers-0004-every-state-machine-has-the-framework-procedures.md) | Every state machine has `requestTimer` and `cancelTimer` without naming them, as every Smithy model includes its prelude, and inherits from no other file. |

## Implementation guidance

You build the timer service on your own infrastructure. Some ways to do it:

| Infrastructure | Approach |
|---|---|
| AWS EventBridge Scheduler | Create a one-time schedule with `timerId` as the schedule name, or update it when one by that name is waiting. Target an EventBridge bus with the callback event type and payload. Cancel by deleting the schedule by name. |
| Quartz / Spring | Schedule a one-time job with `timerId` as the job key, replacing any job with that key. Store the callback event type and payload in the JobDataMap. Send the callback event from the job. Cancel by unscheduling the job key. |
| Azure Durable Functions | Use durable timers. Store the callback in orchestration state. Cancel using the instance id derived from `timerId`. |
| Cron / database | Store pending timers with fire time, callback event type, and callback payload, one row per `timerId`, which a new request overwrites. A polling job finds due timers, sends the callback events, and marks them fired. Canceling deletes the row. |

Whatever you use, a second request with the same `timerId` must replace the
waiting timer rather than create a second one.

## References

- [Behavioral Contract DSL: Timer design](behavioral-contract-dsl.md#timer-design)
- [ISO 8601 Duration format](https://en.wikipedia.org/wiki/ISO_8601#Durations)
- [CloudEvents specification](https://cloudevents.io/)
