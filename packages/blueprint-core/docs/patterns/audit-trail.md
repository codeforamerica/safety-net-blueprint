---
description: "Keep the history of who changed what once, from the events every domain sends, not in each domain."
---

# Audit trail

## Summary

The history of who changed what, and when, is kept once, from the [events](../concepts/inter-domain-communication.md) every domain sends, rather than by each domain for its own records. The [platform](../concepts/platform.md)'s event log, which every contract set gets, holds every event and can be queried across domains. A deployment that needs more, such as longer retention or its own reports, runs an audit service that follows every domain's events, and the same rules apply.

## Use when

- A domain's records change and the change has to be traceable: who made it, when, and what it was before.

## Don't use when

- The history is part of the domain's own meaning, such as the past versions of a document that people read and compare.
  - `use_instead`: Records in the domain's own contract, with their own operations.
- Someone needs to know the change happened, to react to it.
  - `use_instead`: A domain event, which also lands in the history ([cross-domain communication](cross-domain-communication.md#domain_event)).

## Rules

- Don't add audit tables, history resources or changed-by fields to a domain to keep history; send events, and leave keeping history to the event log, or to an audit service.
- Make sure every change worth auditing sends an event. Creating, updating and deleting through the API, or through a state machine [step](../concepts/behavioral-contract-dsl.md#function-model)'s call to the API, send events on their own. An [action](../concepts/behavioral-contract-dsl.md#state-machine-files--state-machineyaml)'s changes to its own record don't send an `updated` event: give an action that changes something worth auditing an [`emit:`](../concepts/behavioral-contract-dsl.md#event-model) step, with what it changed in the event's data.
- Make each change's event, with the record's earlier events, enough to rebuild the record. The framework's own events already are: a create carries the whole record, an update carries each changed field with its value before and after, and a delete names the record and carries nothing more, since its earlier events already hold what it was.
- Don't require a way of storing records in a contract. Event sourcing, keeping the events as the record of truth and rebuilding records from them, is a choice an implementation may make, and the rule above is what lets it.
- Carry who did it and what caused it in the event envelope's attributes (`authid`, `causationid`, `traceparent`; see [event attributes](../conventions/events.md#attributes)), not in the event's data.
- Find a record's history by its id: every domain uses the record's id as the `subject` of events about it, so `GET /platform/events?subject={id}` lists what happened to it across domains. Narrow it with `type`, `source`, `traceid`, `start` and `end` ([events endpoint](../conventions/events.md#events-endpoint)).

## Example

A support agent changes a ticket's priority with `PATCH /tickets/{ticketId}`. The tickets domain sends `tickets.ticket.updated`, with the priority before and after in its data and the agent as its `authid`. `GET /platform/events?subject={ticketId}` then lists everything that happened to that ticket, in every domain, in order.

## Rationale

[Events: audit trail pattern](../concepts/inter-domain-communication.md#audit-trail-pattern)
