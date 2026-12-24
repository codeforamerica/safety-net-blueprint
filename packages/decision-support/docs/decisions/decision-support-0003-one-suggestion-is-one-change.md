---
description: "Changes that depend on each other go together, in one patch; the rest are separate"
status: accepted
---

# One suggestion is one change

## Context and Problem Statement

A model reading a conversation can find several changes
at once, so how they are grouped decides what a person can accept or turn down.

## Decision Drivers

- A person may agree with three of five changes.
- A dismissed change is remembered so it is not proposed again, which needs each
  change on its own.
- Some changes only make sense together: a line item can't name an order that
  doesn't exist yet.

## Considered Options

- **(A)** One suggestion per batch, accepted or dismissed whole.
- **(B)** One suggestion per change. Whatever turns a result into suggestions
  splits it. A new order and its line items couldn't be proposed together.
- **(C) ✓** One suggestion per set of changes that depend on each other, such
  as a new order and its line items, in one patch, accepted or dismissed whole.
  Changes that don't depend on each other are separate suggestions, and each
  accept takes one suggestion.

## Decision Outcome

Chosen option: C.

## More Information

From [decision-support](../decision-support.md).
