---
description: "Many states require supervisor sign-off before a determination is final"
status: accepted
---

# `pending_review` as a dedicated supervisor sign-off state

## Context and Problem Statement

Whether supervisor approval before determination is a first-class lifecycle state or an ad-hoc step outside the state machine.

## Decision Drivers

- Many states require supervisor approval before a determination is finalized. Federal quality control (7 CFR Part 275 for SNAP) reviews a sample of cases but doesn't prescribe an approval step. Without a first-class state, this approval is invisible to the state machine — no SLA accountability, no audit event, no queue visibility.
- This is distinct from escalation: escalation is upward for help or urgency; `pending_review` is a structured approval gate before completion.
- JSM and ServiceNow both support approval states within workflows; Pega models these as approval shapes in the case lifecycle.

## Considered Options

- **(A)** Ad-hoc approval step outside the state machine
- **(B) ✓** `pending_review` as a dedicated state; caseworker submits via `submit-for-review`; supervisor either approves (→ `completed`) or returns (→ `in_progress`); SLA clock keeps running

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States where regulation explicitly excludes review time from the deadline can add `pending_review` to an SLA type's `pauseWhen` via overlay.

From [workflow-architecture](../workflow-architecture.md).
