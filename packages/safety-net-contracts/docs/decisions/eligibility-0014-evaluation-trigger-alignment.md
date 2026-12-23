---
description: "Each submission-time evaluation fires on the event that guarantees its required data exists"
status: accepted
---

# Evaluation trigger alignment

## Context and Problem Statement

Which event triggers each submission-time evaluation — and how Eligibility avoids evaluating before all Decisions are created when multiple Decisions are seeded in rapid succession.

With Intake creating the Determination and all Decisions in a single submission handler, there is a window between Determination creation and the last Decision being created. Evaluation that requires the full household picture (all Decisions) must not fire before that window closes.

## Decision Drivers

- Expedited SNAP screening (`ExpeditedScreeningRequest`) requires only `household` data, which is on the Determination snapshot. It does not need any Decisions to exist. Triggering on the first SNAP Decision would work today but is fragile.
- Medicaid ex parte evaluation is inherently per-member: it uses only that Decision's `memberSnapshot` and the electronic check results for that member. No coordination with other Decisions is required.
- Final determination needs all Decisions and all post-review data. `intake.application.review_completed` is the explicit signal from Intake that review is complete and all data is ready.

## Considered Options

- **(A)** All submission-time evaluations trigger on `eligibility.decision.created`; a coordination mechanism tracks whether all Decisions are present before household-level evaluations run
- **(B)** ✓ Each evaluation fires on the event that guarantees its required data exists: expedited SNAP on **Determination creation** (household data only, no Decisions needed); Medicaid ex parte on each **Medicaid Decision creation** (per-member, no coordination needed); final determination on `intake.application.review_completed` (all Decisions exist, snapshots refreshed)

## Decision Outcome

Option B avoids the coordination problem entirely by aligning each trigger with its actual data dependency. No separate "seal" or "all Decisions ready" event is needed. The `eligibility.decision.created` event continues to trigger Medicaid data exchange initiation — the only submission-time evaluation that requires individual Decision existence.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
