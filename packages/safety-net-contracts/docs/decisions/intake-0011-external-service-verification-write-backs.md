---
description: "Obligation status → `Verification` record; verified facts → `ApplicationMember` fields."
status: accepted
---

# External service verification write-backs

## Context and Problem Statement

When an external service call (e.g., FDSH citizenship check) completes, the result carries two distinct kinds of information: whether the verification obligation is satisfied (was the check conclusive?) and the verified fact (the confirmed citizenship status). These are different concerns: obligation status determines whether a document fallback is needed and belongs on the `Verification` checklist entry; verified facts are person attributes that eligibility will use for determination and belong on `ApplicationMember`. The question is how to split these on write-back — and whether any verification status belongs on `ApplicationMember` at all once `Verification` exists as a unified checklist entity.

## Decision Drivers

- All federal external verification services operate per-person: fdsh_ssa checks citizenship and identity per SSN; fdsh_fti and ssa_ievs check income per SSN; fdsh_vlp and save check immigration status per person. None return household-level aggregate results.
- Writing the obligation outcome directly to `ApplicationMember` as a status field blends checklist management with member data. Once `Verification` exists as a unified checklist entity (see [Decision 9](intake-0009-verification-checklist-generation.md)), obligation status naturally belongs there, not as a separate field on `ApplicationMember`.
- Writing verified facts (confirmed income amount, confirmed citizenship status) to `ApplicationMember` is correct — those are person facts that belong on the member record and are used by the eligibility domain for determination.

## Decision Outcome

Obligation status → `Verification`; verified facts → `ApplicationMember`. No verification status fields live on `ApplicationMember` — those belong on `Verification`.

## More Information

From [intake-architecture](../intake-architecture.md).
