---
description: "Intake creates both at submission; Eligibility owns and evaluates them"
status: superseded by eligibility-0016
---

# Who creates Determination and Decision records

## Context and Problem Statement

Whether Eligibility creates its own Determination and Decisions in response to the application submitted event, or whether Intake creates them as part of its submission handler before Eligibility begins evaluation.

## Decision Drivers

- At submission time, Intake holds the authoritative data about who applied and for what programs — member records, program selections, household data, income, expenses, and assets are all in Intake's domain. Eligibility does not own or have direct access to this data.
- The current two-step chain — Eligibility creates Determination → `eligibility.determination.created` → Intake creates Decisions — introduces timing complexity and a cross-domain write in the wrong direction. Intake writing into Eligibility's domain is acceptable under the two-condition constraint (Intake is authoritative; fire-and-forget). Eligibility writing back into Intake to trigger Decision creation reverses the dependency without a clear authority justification.
- Submission-time evaluations (expedited SNAP screening, Medicaid ex parte) fire immediately at submission — before any caseworker action. They require the application snapshot to already exist on the records at the moment evaluation begins. If Eligibility creates the Determination first, it cannot populate the snapshot without querying Intake synchronously.
- IBM Cúram, Salesforce Government Cloud, and most major case management platforms create evaluation records as part of the intake submission step, not asynchronously afterward. This is the natural place where the authoritative data is assembled and handed off to the rules engine.

## Considered Options

- **(A)** Eligibility subscribes to `intake.application.submitted`, creates the Determination, emits `eligibility.determination.created`, and Intake subscribes to that event to create Decisions — a two-step chain with Eligibility and Intake taking turns writing into each other's domain
- **(B)** ✓ Intake creates the Determination and all Decisions in its submission handler, pre-populating each with an application data snapshot; Eligibility owns the records and begins evaluation immediately

## Decision Outcome

Chosen option: B.

Option B eliminates the event chain, reduces timing complexity, and puts record creation with the domain that holds the data to seed it correctly. The `eligibility.determination.created` subscription is removed from Intake's state machine. See [Cross-domain seeding pattern](../../../blueprint-core/docs/patterns/cross-domain-communication.md#seeding) for the two-condition constraint that governs when Intake may write into another domain.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
