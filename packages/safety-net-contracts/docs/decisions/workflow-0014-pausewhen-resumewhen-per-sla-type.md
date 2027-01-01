---
description: "Different SLA types can pause on different conditions"
status: accepted
---

# `pauseWhen`/`resumeWhen` per SLA type

## Context and Problem Statement

Whether SLA clock pause/resume behavior is determined by a hardcoded state list or by per-SLA-type conditions.

## Decision Drivers

- Different SLA types may need different pause behavior on the same state. A state might pause `snap_standard` but not `snap_expedited` during `awaiting_client`. A hardcoded state list cannot express this.
- ServiceNow's on-hold conditions work the same way — conditions are expressed per SLA definition, not as a global state list.
- Warning thresholds are expressed as a percentage of total SLA duration (75%) rather than a fixed offset, so they scale correctly across deadline lengths.

## Considered Options

- **(A)** Global pause/resume state list shared across all SLA types
- **(B) ✓** `pauseWhen` and `resumeWhen` are conditions defined per SLA type, evaluated on every transition

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** `pauseWhen` conditions can be tightened or loosened per regulatory interpretation via overlay.

From [workflow-architecture](../workflow-architecture.md).
