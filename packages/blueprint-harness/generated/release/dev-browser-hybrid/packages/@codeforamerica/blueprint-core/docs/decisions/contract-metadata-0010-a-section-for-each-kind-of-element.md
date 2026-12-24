---
description: "Six sections, one per kind of element: schema, operations, state-machine, registry, events, facts; operations are state machine actions, keyed {object}.{action}"
status: accepted
---

# A section for each kind of element

## Context and Problem Statement

Which sections an annotation file has, and what keys each takes.
[Decision 2](contract-metadata-0002-annotation-file-sections.md) chose three,
`schema`, `operations` and `events`, with `operations` keyed by a state machine
action's id or by an OpenAPI `operationId`. Contracts then needed annotations
on ruleset facts, on a state machine's states, and on registry entries and enum
values, so an app could show a label for each from the contracts.

## Decision Drivers

- Validation checks each key against the contract that defines the element,
  so it has to know from the section which kind of element a key names
  (Decision 2's reason, which still holds).
- An action's id is unique only within its state machine. A key with the
  machine's object, such as `ticket.resolve`, is unique in the domain.
- An action and the request the build generates for it are the same thing, so
  one key covers both.
- The TypeScript client generator reads the sections from the annotations
  schema, so it picks up a new section without changes of its own.

## Considered Options

- **(A)** Three sections, as Decision 2 chose.
- **(B) ✓** A section for each kind of element: `schema`, `operations`,
  `state-machine`, `registry`, `events` and `facts`.

## Decision Outcome

Chosen option: B. Each section's keys resolve against one contract:

- `schema`: fields, by path from the resource (`ticket.reporterEmail`), and an
  enum field's values, by the field's path and the value
  (`ticket.channel.email`);
- `operations`: state machine actions, as `{object}.{action}`
  (`ticket.resolve`);
- `state-machine`: state machine states, as `{object}.{state}`
  (`ticket.open`);
- `registry`: registry entries, as `{type}.{entryId}`
  (`ticket-categories.billing`);
- `events`: events, by type (`tickets.ticket.resolved`);
- `facts`: ruleset facts, as `{ruleset}.{fact}` (`priority.isUrgent`).

A key that matches nothing is a validation error,
`unknown-annotation-{section}-key`. This replaces
[Decision 2](contract-metadata-0002-annotation-file-sections.md).

### Consequences

An operation that isn't a state machine action, such as a list, a get or a
`PATCH`, can't be annotated: an `operations` key naming it is an error.
Annotating one takes a change to the annotations schema and the validator.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
