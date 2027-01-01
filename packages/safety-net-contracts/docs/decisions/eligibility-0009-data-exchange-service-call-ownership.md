---
description: "Intake calls verification-oriented services; Eligibility calls determination-oriented services"
status: accepted
---

# Data exchange service call ownership

## Context and Problem Statement

Which domain — Intake or Eligibility — is responsible for initiating each category of data exchange service call, and on what basis.

## Decision Drivers

- Some data exchange calls produce **verification evidence**: results that are stored against a verification item, reviewed by a caseworker, and used to satisfy or fail a document requirement. These belong in Intake because verification item ownership belongs there.
- Other data exchange calls feed directly into **determination logic**: results that are evaluated against program eligibility criteria (income thresholds, existing coverage) without producing a verification item or requiring caseworker review. These belong in Eligibility because they are part of the rules evaluation, not the data collection process.
- Mixing these responsibilities would mean Intake evaluates eligibility criteria (wrong domain) or Eligibility manages verification items (wrong domain).

## Considered Options

- **(A)** ✓ Intake calls verification-oriented services (identity, citizenship, immigration status, income verification — results stored as evidence against verification items); Eligibility calls determination-oriented services (MAGI income threshold evaluation, existing coverage checks — results used directly in the rules engine)
- **(B)** One domain owns all data exchange calls and shares results with the other

## Decision Outcome

Chosen option: A.

Option A follows the domain boundary directly: each domain calls the services it needs to do its own job. Intake needs verification evidence to manage its verification items; Eligibility needs income and coverage data to evaluate MAGI criteria. Neither needs what the other calls.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
