---
description: "Each domain handles its own reactions; the publishing domain has no knowledge of downstream behavior"
status: accepted
---

# Reactive cross-domain coordination via event subscriptions

## Context and Problem Statement

When an event from one domain should trigger a state change in another domain, where does the coordination logic live?

## Decision Drivers

- If a domain's state machine directly calls another domain's transitions, it becomes coupled to that domain's API and lifecycle. States that want to suppress or modify that behavior must modify the publishing domain's contracts — a poor overlay target.
- ServiceNow Business Rules, Salesforce Platform Events, Pega Event Strategies, and IBM Cúram lifecycle handoffs all use a reactive subscription model where each domain handles its own reactions.

## Considered Options

- **(A)** Originating domain state machine directly calls downstream domain transitions (imperative push)
- **(B) ✓** Each domain declares event subscriptions in its own state machine; the originating domain emits events and has no knowledge of reactions (reactive subscription)

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States override a domain's state machine to change conditions under which an event triggers a downstream transition, without touching the originating domain's contracts.

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
