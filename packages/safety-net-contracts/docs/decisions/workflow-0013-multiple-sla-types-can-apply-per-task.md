---
description: "A SNAP task may become expedited after creation — both deadlines apply"
status: accepted
---

# Multiple SLA types can apply per task

## Context and Problem Statement

Whether a task can have multiple active SLA deadlines simultaneously.

## Decision Drivers

- A SNAP application initially filed as standard may later be determined to qualify for expedited processing. Both the 30-day standard and 7-day expedited deadlines then apply simultaneously.
- IBM Cúram's single-deadline-per-process model cannot express this without custom logic.
- JSM and ServiceNow both support multiple SLA records per work item.

## Considered Options

- **(A)** One SLA deadline per task
- **(B) ✓** Each task carries one `slaInfo` entry per applicable SLA type; multiple can apply simultaneously

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
