---
description: "CloudEvents log is the immutable audit record; ExternalServiceCall governs the call lifecycle and serves as the correlation handle"
status: accepted
---

# Events as audit trail; ExternalServiceCall for lifecycle

## Context and Problem Statement

How to satisfy the federal audit trail requirement for data matching, and what role ExternalServiceCall plays.

## Decision Drivers

- Federal data matching (7 CFR § 272.8 for SNAP, 42 CFR §§ 435.940–435.965 for Medicaid) is reviewed in audits and quality control, and Medicaid case records must keep the information obtained electronically (42 CFR § 431.17(b)(1)(iii)); a durable record of each call helps a state show what was matched and when.
- Domain events emitted on ExternalServiceCall transitions capture who called what service, when, and with what result — exactly the information federal audit requires.
- ExternalServiceCall also serves as the correlation handle: adapters call back to the ExternalServiceCall record when a result arrives.
- Treating ExternalServiceCall itself as the immutable audit record would duplicate information already in the event log and create an inconsistency — the event log is the audit record for all other domains.

## Considered Options

- **(A)** ExternalServiceCall as immutable audit record — call records are the primary compliance artifact
- **(B) ✓** Events as audit trail — CloudEvents log provides the immutable audit record; ExternalServiceCall governs the call lifecycle and serves as the correlation handle for adapter callbacks

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
