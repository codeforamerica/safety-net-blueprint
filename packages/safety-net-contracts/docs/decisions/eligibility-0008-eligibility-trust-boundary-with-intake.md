---
description: "Eligibility trusts Intake's ready-for-determination signal and does not independently verify application completeness"
status: accepted
---

# Eligibility trust boundary with Intake

## Context and Problem Statement

Whether Eligibility independently verifies that an application is complete and all verifications are resolved before running the rules engine, or whether it trusts Intake's signal that the application is ready for determination.

## Decision Drivers

- Deciding whether verifications are complete enough to proceed is Intake's judgment to make — not Eligibility's; even if verification data is visible in the application payload Eligibility receives, re-evaluating completeness would duplicate Intake's decision-making authority, not just read its data
- The ready-for-determination signal is Intake's authoritative declaration that its process is done; treating it as a hint to double-check rather than a guarantee undermines the domain boundary and creates an implicit coupling between Eligibility's rules and Intake's internal verification model

## Considered Options

- **(A)** ✓ Eligibility trusts the ready-for-determination signal as a guarantee that the application is complete; it runs the rules engine immediately without querying verification status
- **(B)** Eligibility independently queries Intake to confirm all verification items are resolved before running the rules engine

## Decision Outcome

Chosen option: A.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
