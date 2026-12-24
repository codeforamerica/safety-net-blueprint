---
description: "Keeps automated callbacks distinguishable from human actions in the audit trail"
status: superseded by workflow-0021
---

# Automated verification uses a dedicated system-triggered transition

## Context and Problem Statement

Whether automated callbacks from verification services use the same `resume` trigger as human caseworkers or a dedicated trigger.

## Decision Drivers

- SNAP and Medicaid QC requirements distinguish automated callbacks from human caseworker actions in the audit trail. A separate trigger keeps domain events distinguishable and allows the request body to carry verification result data (source, result summary).
- A relaxed guard on the shared `resume` trigger would allow system actors to use it, but the resulting domain event would be indistinguishable from a human resuming the task.

## Considered Options

- **(A)** Shared `resume` trigger, guarded to allow system actors
- **(B) ✓** Dedicated `auto-resume` trigger, guarded by `callerIsSystem`; produces a distinct `task.system_resumed` event

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
