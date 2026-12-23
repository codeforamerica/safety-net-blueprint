---
description: "State is a first-class stored field, changed only via named transitions"
status: accepted
---

# Task state is explicit, not derived

## Context and Problem Statement

Whether task state is stored as an explicit field or computed from timestamps and other conditions.

## Decision Drivers

- Deriving state from timestamps is fragile — if `completedAt` is set but then cleared, the state is ambiguous; if a timer fires but the update fails, the state is silently wrong
- All major platforms store task state explicitly: JSM (`status`), ServiceNow (`state`), Pega (`pyStatusWork`), Appian (`status`), WS-HumanTask (explicit state enum)
- Explicit state is directly queryable and produces clean audit events on each transition

## Considered Options

- **(A)** Derive state from timestamps and conditions
- **(B) ✓** Store state as an explicit first-class field, changed only via named transitions

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
