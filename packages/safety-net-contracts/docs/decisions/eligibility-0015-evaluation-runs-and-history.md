---
description: "Evaluate endpoints support trial and official runs; platform entity lifecycle events provide the audit history"
status: accepted
---

# Evaluation runs and history

## Context and Problem Statement

Whether trial evaluation runs during caseworker review are supported, and how the audit trail for each evaluation is maintained.

Caseworkers commonly run the rules engine multiple times during review — correcting income figures, adding household members, resolving verifications, and re-running to see the effect before committing. The blueprint needs a way to support these intermediate runs without affecting official Decision records.

## Decision Drivers

- Trial runs and official runs invoke the same rules engine with the same inputs; the difference is only what happens to the result — trial runs do not update Decision status or fire downstream events
- For SNAP, both the determination-level and per-Decision-level evaluate paths require full household data — SNAP income and resource tests apply to the household as a unit, so a per-Decision evaluate must access all members' current data via the Determination link; Medicaid MAGI evaluation is per-person and requires household composition for FPL calculation but not all members' income data
- The platform event log already records every entity lifecycle event — full fields on create, changed fields on update — queryable by subject (entity ID) and trace ID, providing a complete reconstruction of entity state at any point in time.
- Each evaluate call refreshes the application data snapshots on the Determination and relevant Decisions from current Intake data before invoking the rules engine. When snapshots change, the platform event log records the updated entity state — the sequence of update events across evaluate calls is the audit history of what data changed during review.
- IBM Cúram and Salesforce Government Cloud both support simulation/trial evaluations; both treat the platform event log (or equivalent) as the audit record rather than a separate evaluation entity.

## Considered Options

- **(A)** No trial run support — evaluation only happens on the official event-driven path; caseworkers cannot preview outcomes before marking review complete
- **(B)** ✓ Add evaluate endpoints for both trial and official runs; audit history comes from entity lifecycle events on Decision and Determination (updated entity state logged via `decision.updated` and `determination.updated`); trace context propagated through snapshot refresh → rules engine → status update links the data state to the outcome in the event log

## Decision Outcome

Chosen option: B.

Option B reuses existing platform infrastructure and avoids a new entity. The snapshot refresh on each evaluate call naturally produces `decision.updated` and `determination.updated` events recording the updated entity state — replaying these events reconstructs the data state at any point in the review cycle. For official runs, the trace ID propagated through the evaluate sequence links the data snapshot to the Decision outcomes in the event log. Trial runs return projected outcomes synchronously and publish the same lifecycle events; they do not update `Decision.status` or fire `eligibility.decision.completed` events.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
