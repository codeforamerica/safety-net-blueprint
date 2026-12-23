---
description: "Obligation-centric `Verification` entity — evidence accumulates as sub-items; replaces `ApplicationDocument` and `ApplicationMember.verifications[]`."
status: accepted
---

# Unified Verification entity

## Context and Problem Statement

Verification at intake covers two types of obligations: electronic data source checks (FDSH, SAVE, IEVS) and requests for paper documents. For citizenship and immigration, these are two phases of the same obligation — ex parte rules require the electronic check first; a document can only be requested if the check is inconclusive. If electronic check results and document requests are tracked in separate structures, there's no single lifecycle covering both phases, caseworkers must consult two data structures to see the full verification state, and the two-phase ex parte flow can't be modeled as one obligation progressing through states. The question is whether to unify these into a single `Verification` entity.

## Decision Drivers

- Pega, Salesforce PSS, and Cúram all converge on a unified verification entity covering both paper and electronic — the industry has settled this
- A split model (`ApplicationDocument` for paper + `ApplicationMember.verifications[]` for electronic) prevents a single lifecycle from applying to both types and forces caseworkers to consult two structures for one obligation

## Considered Options

- **(A)** Separate entities — `ApplicationDocument` for paper requirements; `ApplicationMember.verifications[]` for electronic results; two structures, two query paths, no shared lifecycle
- **(B)** ✓ Unified `Verification` entity — single endpoint covers the full checklist; electronic and document evidence accumulate as sub-items on the same record; shared lifecycle applies to both

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
