---
description: "Electronic eligibility evaluation at submission applies to Medicaid only; SNAP has the binary expedited flag; other programs get neither"
status: accepted
---

# Submission-time electronic evaluation scope

## Context and Problem Statement

Which programs receive electronic eligibility evaluation at submission — querying federal data sources to attempt an immediate Decision before caseworker review — and which do not.

## Decision Drivers

- The Medicaid ex parte rule (42 CFR § 435.911) requires electronic checks before a caseworker is involved; this rule is what makes submission-time evaluation mandatory for Medicaid
- For SNAP and TANF, applicants typically do not provide enough information at submission to make a reliable electronic determination — income and household data are self-reported and unverified at that point; the only submission-time evaluation the baseline supports for SNAP is the binary expedited flag, which uses only gross income and liquid resources against simple thresholds

## Considered Options

- **(A)** Electronic evaluation at submission for all programs — attempt an immediate Decision for SNAP, Medicaid, TANF, and others using whatever data is available
- **(B)** ✓ Electronic evaluation at submission only for Medicaid; SNAP gets only the binary expedited flag; TANF and other programs get neither at baseline

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** See [Submission-time electronic evaluation for non-Medicaid programs](../eligibility-architecture.md#submission-time-electronic-evaluation-for-non-medicaid-programs).

From [eligibility-architecture](../eligibility-architecture.md).
