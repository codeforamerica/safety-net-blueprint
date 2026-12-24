---
description: "Rules-driven `Verification` records cover both paper document requirements and electronic check obligations."
status: accepted
---

# Verification checklist generation

## Context and Problem Statement

Federal regulations require states to verify specific facts before certifying a household, but what must be verified, how (electronic first or document-only), and whether a document can even be requested varies by program, member attributes, and state policy. For citizenship and immigration, ex parte rules (42 CFR § 435.911) prohibit requesting a document until an electronic check has been attempted — the obligation has two phases: electronic check first, document request only if inconclusive. The verification checklist must track both phases as part of the same obligation, not as separate structures. The question is how obligations are generated at submission — hardcoded in domain logic or driven by a configurable rules layer — and whether electronic and document obligations share one entity type or are split.

## Decision Drivers

- All major platforms (Cúram, Pega, Salesforce) support configurable verification checklists driven by rules; none hardcode requirements in the intake entity
- A document-only checklist can't represent the ex parte two-phase flow: when FDSH returns verified, there is no document to track — the obligation is still satisfied; electronic results need a home in the checklist

## Considered Options

- **(A)** Hardcoded in intake — requirements defined as static program-to-document mappings; simpler but not state-customizable
- **(B)** ✓ Rules-driven unified checklist — `all-match` rule sets generate `Verification` records covering both document and electronic obligations; states customize via overlay; intake domain has no verification requirement logic; consistent with Pega, Cúram, and Salesforce patterns; supports ex parte two-phase flow without a separate entity type

## Decision Outcome

Chosen option: B.

## More Information

**Verification categories:** `income`, `identity`, `residency`, `citizenship`, `immigration`. Residency is SNAP-required (7 CFR § 273.2(f)(1)(vi)) and document-only — no electronic check exists. Citizenship and immigration are created per member, for Medicaid.

From [intake-architecture](../intake-architecture.md).
