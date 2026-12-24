---
description: "A change names its operation, and a change to data is a JSON Patch to an editable composition; anything else has a category"
status: accepted
---

# Two kinds: a proposed operation, or information

## Context and Problem Statement

Some suggestions are changes to make and some are only
things to notice, so how a suggestion says what it is decides what accepting
it does.

## Decision Drivers

- The contracts already name every change a person can make, as an operation
  with its request schema; Arazzo names an operation the same way.
- A question to ask or a risk to probe changes nothing, and differs by domain.
- Data exchange already gives each service type its own result schema.
- A person reviewing a change needs to see the record as it would be, and the
  rules run on it, before accepting. An operation and its arguments don't say
  that; every app would work it out from the operation's method and path.
- A model often finds a new record together with records that refer to it,
  such as a new order and its line items.

## Considered Options

- **(A)** A patch written straight to the records on accept. It would bypass
  each operation's own rules.
- **(B) ✓** A proposed change names its operation and arguments, checked against
  the contracts when proposed, in the shape an Arazzo step names a call.
  Everything else names a category its domain declares, says what it points
  out in a message, or both.
- **(C) ✓** A change to data is a proposed change whose call is a JSON Patch
  (RFC 6902) to an `editable` composition (see
  [Resource Composition](../../../blueprint-core/docs/concepts/resource-composition.md#editable)),
  whose records are keyed by id. It's still a proposed change, not a new kind:
  an app knows to preview it because the operation takes
  `application/json-patch+json`. On accept, the composition applies it all or
  nothing, making each change through its record's own operation as the person
  who accepts, so Decision 4 still holds. New records carry ids the proposer
  chooses, so a change can refer to a record another change creates. Each
  `replace`, and each `remove` of a field, comes right after a `test` of what
  the proposer read, so a change based on old data is refused. Each evidence
  entry may name the change it backs up by its path. Operations stay for
  actions that aren't changes to data, such as starting an interview.

## Decision Outcome

Chosen option: B and C.

## More Information

From [decision-support](../decision-support.md).
