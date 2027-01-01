---
description: "fdsh_medicare and fdsh_vci are eligibility's calls — not intake Verification obligations."
status: accepted
---

# Existing coverage check ownership

## Context and Problem Statement

Intake initiates electronic checks for facts applicants declare — citizenship, income, immigration status. If a check is inconclusive, the caseworker requests a supporting document from the applicant. The `Verification` checklist models this two-phase obligation. Existing coverage checks (Medicare enrollment via fdsh_medicare, employer-sponsored insurance via fdsh_vci) are different: the applicant does not declare existing coverage — the system proactively checks. If inconclusive, there is no document an applicant can provide and no caseworker action to take. The result is a determination input, not an applicant-facing obligation. The question is whether to model these checks as intake Verification entries (keeping all electronic checks in one domain) or as eligibility inputs (matching their actual purpose).

## Decision Drivers

- The result informs the eligibility determination directly (existing coverage affects Medicaid eligibility) rather than resolving an applicant obligation. Caseworkers do not need to act on existing coverage results in intake — the outcome flows to the eligibility determination.
- Modeling existing coverage as an intake Verification would create a Verification with no document request path and no applicant-facing action, which is inconsistent with what the Verification checklist represents.

## Considered Options

- **(A)** Intake initiates fdsh_medicare and fdsh_vci at submission, stores results as `existing_coverage` Verifications — keeps all electronic checks in one domain; but requires a Verification category with no applicant-facing resolution path
- **(B)** ✓ Eligibility initiates fdsh_medicare and fdsh_vci as part of its determination process — existing coverage is a determination input, not a verification obligation; intake has no `existing_coverage` Verification category; the results belong to eligibility's domain

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
