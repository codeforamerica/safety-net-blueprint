---
description: "Cancellation has federal reporting implications; notification is a consumer concern"
status: superseded by workflow-0022
---

# `cancel` is supervisor-only; no `notify` effect

## Context and Problem Statement

Two related decisions for `cancel`: who can trigger it, and whether the state machine should have a built-in notification side effect.

## Decision Drivers

- Cancelling a benefits task has federal reporting and client appeal implications — caseworkers cannot cancel unilaterally. JSM, ServiceNow, and IBM Cúram all restrict cancellation to privileged roles.
- A `notify` effect type would couple the workflow domain to specific notification delivery mechanisms. States that need notifications should build notification services that subscribe to domain events — a decoupled model.

## Considered Options

- **(A)** Allow caseworkers to cancel; include `notify` effect type
- **(B) ✓** `cancel` restricted to supervisors; no `notify` effect type — notification is handled by consumers of domain events

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States wanting a worker-initiated cancellation request with supervisor approval can model this via a custom `request-cancel` state.

From [workflow-architecture](../workflow-architecture.md).
