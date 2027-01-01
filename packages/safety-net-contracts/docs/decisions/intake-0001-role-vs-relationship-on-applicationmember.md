---
description: "Separate `role` and `relationship` fields — no vendor conflates them."
status: superseded by intake-0020
---

# Role vs. relationship on ApplicationMember

## Context and Problem Statement

An `ApplicationMember` record captures two distinct attributes: the person's role in the application process (primary applicant, household member, authorized representative) and their family relationship to the primary applicant (spouse, child, parent). These can overlap — an authorized representative may also be a family member; a non-applying household member has no application role but does have a family relationship that matters for MAGI tax-household composition. A single field cannot represent both simultaneously. The decision is whether to encode both in one field or maintain them as separate fields.

## Decision Drivers

- No major vendor conflates these — Cúram, Salesforce, and Pega all have separate fields for application-process role and family relationship

## Considered Options

- **(A)** Single `relationship` field encoding both application role and family relationship
- **(B)** ✓ Separate `role` field (application process role: primary_applicant, household_member, non_applying_member, authorized_representative, absent_parent) and `relationship` field (family relationship to primary applicant: spouse, child, parent, etc.). Note: [Decision 3](intake-0003-authorized-representative-modeling.md) extends this to a `roles` array to support multiple simultaneous roles.

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
