---
description: "Relationship to primary applicant only — sufficient for SNAP and most MAGI cases; full pairwise matrix is a known gap."
status: superseded by intake-0020
---

# Member-to-member relationship matrix (MAGI)

## Context and Problem Statement

[Decision 1](intake-0001-role-vs-relationship-on-applicationmember.md) established that each `ApplicationMember` carries a `relationship` field recording their family relationship to the primary applicant. This decision asks whether that field is sufficient or whether a full pairwise matrix — capturing relationships between any two household members — is required. MAGI Medicaid determines household composition from tax filing relationships, and most cases are covered by per-member fields (`claimedAsDependentBy`, `taxFilingStatus`) combined with relationship to the primary. But one edge case requires knowing the relationship between two non-primary members: a child not claimed as a tax dependent by anyone must be counted in the household of a parent also living in the household — a link that relationship-to-primary doesn't capture. The decision is whether to add a pairwise relationship matrix to cover this case or accept it as a known gap in the baseline.

## Decision Drivers

- Cúram and MAGI-in-the-Cloud capture full pairwise relationships; Pega and CalSAWS capture only relationship to the primary applicant
- A pairwise matrix grows as N×(N-1) directed pairs; most intake forms guide applicants through dependency questions in a way that populates `claimedAsDependentBy` correctly, covering the gap in practice

## Considered Options

- **(A)** ✓ Relationship to primary applicant only — `relationship` field on ApplicationMember; sufficient for SNAP and most MAGI cases when combined with `claimedAsDependentBy` and tax filing status fields; lean baseline
- **(B)** Full pairwise relationship matrix — separate relationship entity; covers all MAGI edge cases; consistent with Cúram and MAGI-in-the-Cloud; adds complexity for all states including those not implementing Medicaid

## Decision Outcome

Chosen option: A.

## More Information

From [intake-architecture](../intake-architecture.md).
