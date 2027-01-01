---
description: "Eligibility owns the expedited screening evaluation; Intake and Workflow react to the result via event"
status: accepted
---

# Ownership of expedited screening

## Context and Problem Statement

Which domain is responsible for evaluating SNAP expedited screening criteria — whether that evaluation belongs in Intake (data collection) or in Eligibility (program rules and determination).

## Decision Drivers

- Expedited screening is an eligibility determination: it applies program-defined income and resource thresholds to determine which regulatory processing track applies (7 CFR § 273.2(i)); it is not a data collection or intake function
- Placing program-rule evaluation in Intake couples the data collection domain to eligibility criteria that can change independently; any future expedited-equivalent criteria for other programs would follow the same pattern, progressively embedding eligibility logic in the wrong domain

## Considered Options

- **(A)** Intake evaluates expedited criteria at submission and sets the flag on the Application; Eligibility reads it when building its Determination
- **(B)** ✓ Eligibility owns expedited screening: evaluates the criteria, records the result on the Determination, and communicates it to Intake and Workflow via event; each domain acts on the result within its own boundary

## Decision Outcome

Chosen option: B.

Eligibility evaluates and is authoritative. Intake stores a copy of the result on the Application as a deliberate denormalization — the Application is the primary object caseworkers work with, and they should not need a cross-domain query to Eligibility to see whether a case is expedited.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
