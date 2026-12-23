---
description: "Determination and Decision carry a point-in-time snapshot of application data populated by Intake at creation, refreshed at each evaluate call"
status: accepted
---

# Application data snapshot

## Context and Problem Statement

How the Eligibility rules engine receives the application data it needs for evaluation — whether it queries Intake at evaluation time to fetch current data, or whether each Determination and Decision carries a stored copy of the data assembled at creation.

The eligibility adapter is a state-provided black box that cannot call back into the blueprint's APIs. All data must be in the adapter request body. The state machine can only include data it can read from Eligibility's own records — it cannot make a live cross-domain query to Intake at adapter call time.

## Decision Drivers

- The adapter spec defines the required shapes: `IndividualDeterminationRequest` (per-member programs: member context, verification summary) and `HouseholdDeterminationRequest` (household programs: all member contexts, household data, verification summary). The state machine must be able to assemble these request bodies without a live Intake query.
- IBM Cúram calls this the **determination context** — a point-in-time snapshot of application evidence assembled for the rules engine, separate from the live intake records. Salesforce Government Cloud uses dedicated evaluation objects that carry the data through the evaluation workflow. The broader pattern is CQRS / materialized read model: the domain that needs to evaluate data maintains its own read-optimized copy.
- A stored snapshot also provides a durable audit record of exactly what data was used in each evaluation — required for federal reporting, appeals, and oversight reviews.
- Three mechanisms keep the snapshot current across the full application lifecycle: (1) **At submission** — Intake populates snapshots when creating the Determination and Decisions; required because expedited SNAP screening and Medicaid ex parte evaluation fire immediately before any caseworker action. (2) **New member added post-submission** — when a member is added to a submitted application, Intake creates new Decisions for that member × their applied-for programs and populates the snapshot with that member's current data; evaluation begins immediately on the new Decisions. (3) **Evaluate calls** — snapshots are refreshed from current Intake data before invoking the rules engine; caseworker review is the phase where data is corrected and enriched, and evaluating against stale submission-time data would undermine that work. See [Decision 15](eligibility-0015-evaluation-runs-and-history.md).

## Considered Options

- **(A)** Eligibility queries Intake at evaluation time to fetch current application data before each adapter call
- **(B)** ✓ Each Determination and Decision carries a stored snapshot of application data: `Determination.householdSnapshot` (household composition, shelter costs, utilities) and `Decision.memberSnapshot` + `Decision.verificationSummary` (member context, verification statuses). Decision links to its Determination for household-level data when the adapter needs it. The snapshot is populated by Intake at record creation and refreshed at each evaluate call. See [Decision 15](eligibility-0015-evaluation-runs-and-history.md).

## Decision Outcome

Chosen option: B.

Option A requires a synchronous cross-domain query from Eligibility to Intake inside the evaluation flow, creating a runtime dependency that the adapter boundary was designed to avoid. Option B gives the state machine everything it needs in its own domain's records, consistent with the adapter black-box constraint. Refreshing snapshots at each evaluate call (not continuous synchronization) avoids the complexity of maintaining a live projection while still ensuring the adapter receives post-review data when it matters most. That refresh is the evaluate step itself — see [Decision 15](eligibility-0015-evaluation-runs-and-history.md); entity lifecycle events on Decision and Determination record the updated entity state at each evaluate call, providing the audit trail of what data the rules engine received.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
