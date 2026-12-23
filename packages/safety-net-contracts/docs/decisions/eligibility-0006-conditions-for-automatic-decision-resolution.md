---
description: "Automatic Decision resolution applies to Medicaid only when all electronic checks at submission return conclusive results"
status: accepted
---

# Conditions for automatic Decision resolution

## Context and Problem Statement

Under what conditions a Decision can be recorded automatically — without caseworker review — at application submission.

## Decision Drivers

- 45 CFR § 435.911 requires Medicaid to be auto-determined when electronic data is sufficient — income from IRS (FDSH FTI), citizenship from SSA records (FDSH SSA), existing coverage from Medicare and VCI checks
- SNAP cannot be auto-determined: federal law requires a caseworker interview before a SNAP determination (7 CFR § 273.2(e))
- If an application includes both Medicaid and SNAP, Medicaid decisions may auto-complete while SNAP awaits caseworker review; the Determination enters `in_progress` while the SNAP Decisions remain `pending`

## Considered Options

- **(A)** ✓ Auto-determination applies only when: (1) the application includes Medicaid, AND (2) all Medicaid electronic checks at submission return conclusive results; only Medicaid Decisions auto-determine — SNAP and other programs always follow the manual path
- **(B)** Auto-determination applies to any program whose eligibility criteria can be evaluated from data available at submission (state-configurable)

## Decision Outcome

Chosen option: A.

Option A follows the regulatory mandate directly. Option B would require explicit carve-outs for SNAP (which has a mandatory interview requirement) and would create risk for TANF programs that have state-defined interview or verification requirements. The configuration complexity does not justify the limited benefit.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
