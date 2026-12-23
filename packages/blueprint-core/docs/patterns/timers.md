---
description: "Have an event sent later, such as a deadline, and react to it like any other event."
---

# Timers

## Summary

A [state machine](../concepts/behavioral-contract-dsl.md) asks for an event to be sent at a later time, such as a deadline or a reminder, and reacts to it like any other event. A timer service, which whoever runs the system builds on their own scheduling infrastructure, sends it; the framework defines only the events.

## Use when

- Something has to happen when time passes without anything else happening: a response deadline, a reminder, an escalation.

## Don't use when

- The time is only shown or compared, such as a due date on a ticket.
  - `use_instead`: A field on the record, and a guard or filter that compares it.
- Work runs on a fixed schedule across many records, such as a nightly report.
  - `use_instead`: A scheduled job outside the state machines.

## Rules

- Declare each timer type in the machine's `timers:` section ([timer design](../concepts/behavioral-contract-dsl.md#timer-design)); its event is `{domain}.{resource}.{id}`, named like every other event the resource sends.
- Ask for a timer with the `requestTimer` [procedure](../concepts/behavioral-contract-dsl.md#state-machine-files--state-machineyaml), and cancel it with `cancelTimer`. Use `fireAfter` when it counts from now, and `fireAt` when the deadline is stored on the record, with `fireOffset` to fire before it.
- Set `calendarType: business` to count only business days; the default, `calendar`, counts every day.
- Give it an id that can be worked out again, `{domain}.{timerType}.{objectId}`, so cancelling needs no lookup and asking twice keeps one timer.
- Cancel it when the record is dealt with first; a cancel after it fired does nothing, so it's always safe to send.
- React to its event in [`on:`](../concepts/behavioral-contract-dsl.md#event-model), as to any other event; put what the reaction needs in `callback.data`, which comes back unchanged.
- On the mock server, timers don't fire on their own: fire one in a test or scenario with a [timer stub](../../../blueprint-mock-server/docs/mock-server.md#timer-stubs).

## Example

When a support ticket is opened, the tickets domain asks for `tickets.ticket.first_response_deadline` two business days on (`fireAfter: P2D`, `calendarType: business`), with the id `tickets.first_response_deadline.{ticketId}`. If the ticket is resolved first, it cancels the timer; if the timer fires, the tickets domain's reaction escalates the ticket.

## Rationale

[Timers](../concepts/timers.md)
