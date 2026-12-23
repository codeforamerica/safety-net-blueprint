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
- Some changes only make sense together: an income can't name a member who
  doesn't exist yet.

## Considered Options

- **(A)** One suggestion per batch, accepted or dismissed whole.
- **(B)** One suggestion per change. Whatever turns a result into suggestions
  splits it. A new member and their income couldn't be proposed together.
- **(C) ✓** One suggestion per set of changes that depend on each other, such
  as a new member and their income, in one patch, accepted or dismissed whole.
  Changes that don't depend on each other are separate suggestions, and each
  accept takes one suggestion.

## Decision Outcome

Chosen option: C.

## More Information

From [decision-support](../decision-support.md).
