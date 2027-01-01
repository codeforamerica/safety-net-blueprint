---
description: "`legalHold` boolean is orthogonal to the lifecycle — consistent with all major records management vendors."
status: accepted
---

# Legal hold modeling

## Context and Problem Statement

How legal hold — when a document must be frozen and not destroyed — fits into the normal lifecycle without adding a separate set of states just for held documents.

DoD 5015.2 and all five major records management vendors (Laserfiche, Hyland OnBase, OpenText, IBM FileNet/IER, Microsoft Purview) converge on the same four-state lifecycle: active → retained → pending_disposition → destroyed. The naming varies — Purview uses "active/expired/pending disposal/deleted"; Laserfiche uses "active/cutoff/eligible for disposal/destroyed" — but the states are structurally identical. This lifecycle is not a decision point; it is the industry standard required by DoD 5015.2. The decision is how legal hold interacts with it.

## Decision Drivers

- DoD 5015.2 requires hold management that suspends normal disposition. OpenText (Documentum) and IBM FileNet/IER are DoD 5015.2 certified; Laserfiche and Hyland OnBase meet the functional requirements without formal certification.
- No major vendor treats legal hold as a lifecycle state. All implement it as an orthogonal flag that overrides the normal lifecycle — an object on legal hold can still be in `retained` state; the hold prevents advancement to disposition until lifted.
- Records a Medicaid estate recovery claim (42 CFR § 433.36) depends on may need keeping until the claim is resolved; the regulation sets no retention period. A state handles this by setting a very long `retentionYears` or using `document_date` as the trigger on the applicable document type.

## Considered Options

- **(A)** Integrated legal hold state — legal hold is a lifecycle state (e.g., `active → legal_hold → retained → ...`)
- **(B)** ✓ Orthogonal boolean — `legalHold: boolean` is independent of lifecycle; `active → retained → pending_disposition → destroyed` with `legalHold` gating disposition

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
