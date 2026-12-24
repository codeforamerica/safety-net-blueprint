---
description: "The same permissions and rules as making it by hand"
status: accepted
---

# Accepting performs the change as the person who accepts

## Context and Problem Statement

Accepting a proposed change makes it, so whose
authority it is made under decides whether a suggestion can do what the person
accepting it could not.

## Decision Drivers

- An operation's permissions and rules already say who may make a change and
  when.
- An audit has to show who decided, and which change came from which
  suggestion.

## Considered Options

- **(A)** The system makes it. A suggestion could do what the person may not.
- **(B) ✓** It is made as the person who accepts, under the operation's own
  permissions and rules, and its events name the acceptance as their cause.
  They can correct the arguments first.

## Decision Outcome

Chosen option: B.

## More Information

From [decision-support](../decision-support.md).
