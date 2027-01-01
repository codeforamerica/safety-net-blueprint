---
description: "Its state machine evaluates the rules, creates the suggestions, and expires them; anything left expires after a day"
status: accepted
---

# Whatever gives suggestions their context creates and closes them

## Context and Problem Statement

Rules can find things to suggest — an order with
no payment, a ticket with no contact email — but a suggestion only makes sense
in some context: during a conversation, while a record is under review. What
evaluates the rules and creates the suggestions decides whether the domain has
to know about every such context.

## Decision Drivers

- Only the process a suggestion belongs to knows when it applies: when to
  evaluate, when to evaluate again as the record changes, and when it stops
  applying.
- HL7 CDS Hooks has a service, called at a point in a workflow, return
  suggestions.
- A ruleset that finds things should be usable without suggestions — by a
  screen, a report, another service.
- Some suggestions have nothing else that would close them.

## Considered Options

- **(A)** Decision support evaluates rules and expires suggestions by rules of
  its own. It would have to know every context, and a new mechanism to say
  which rules run when.
- **(B)** A service outside the contracts, triggered by events, evaluates the
  rules and creates the suggestions. Nothing in the contracts says what is
  suggested, and the mock has nothing to run it.
- **(C) ✓** The record that gives suggestions their context does it, from its
  own state machine: it evaluates the rules when its context begins and again
  as their inputs change, creates a suggestion for each finding, expires one
  whose finding has cleared, and expires the rest when its context ends. One
  nothing else closes expires at its expiry time, a day after it was proposed
  unless it says otherwise.

## Decision Outcome

Chosen option: C.

A ruleset flags records — each flag returns the ids of the records
it flags — and the state machine says which category each flag is suggested in.
See [From flags to suggestions](../decision-support.md#from-flags-to-suggestions), and, for writing
the ruleset, [Rulesets that flag records](../../../blueprint-core/docs/guides/rules-guide.md#rulesets-that-flag-records).

## More Information

From [decision-support](../decision-support.md).
