---
description: "`roles` array on ApplicationMember — supports multiple simultaneous roles."
status: accepted
---

# Authorized representative — modeling

## Context and Problem Statement

An authorized representative participates in the application but the role is federally constrained differently per program. SNAP (7 CFR § 273.2(n)) requires the authorized rep to be a non-household-member — they cannot also appear as a regular household member. Medicaid (42 CFR § 435.923) is less restrictive — a household member may act as authorized representative, meaning one person legitimately holds both roles simultaneously. The data model must represent both: a SNAP-only authorized rep who is not in the household, and a Medicaid authorized rep who is also a household member.

## Decision Drivers

- Salesforce and Cúram model the authorized representative as a role on the member record — no separate entity. Pega uses a separate reference from the Application.
- A `roles` array resolves the SNAP/Medicaid conflict: a SNAP-only authorized rep carries `[authorized_representative]`; a Medicaid authorized rep who lives in the household carries `[household_member, authorized_representative]`

## Considered Options

- **(A)** Single `role` value on ApplicationMember (`role: authorized_representative`) — consistent with Salesforce and Cúram; simpler; conceptually imprecise for SNAP
- **(B)** Separate reference on Application pointing to a person record — consistent with Pega; accurate for SNAP's non-household-member requirement; adds a separate relationship to manage
- **(C)** ✓ `roles` array on ApplicationMember — keeps the authorized rep as a member record (no separate entity); allows multiple simultaneous roles; accurately represents both SNAP (non-household-member has no `household_member` role) and Medicaid (household member can hold both roles)

## Decision Outcome

Chosen option: C.

## More Information

From [intake-architecture](../intake-architecture.md).
