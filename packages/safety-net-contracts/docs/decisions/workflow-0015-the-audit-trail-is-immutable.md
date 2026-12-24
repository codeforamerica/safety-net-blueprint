---
description: "Federal QC reviews and fair hearings require an unaltered history"
status: accepted
---

# The audit trail is immutable

## Context and Problem Statement

Whether events can be modified or deleted after they are written.

## Decision Drivers

- Federal QC reviews and fair hearings depend on an unaltered history of who acted, when, and why. Allowing mutations would undermine the record's use in those reviews. SNAP's quality control records must be kept for 3 years (7 CFR § 275.4).
- All major platforms maintain read-only audit trails: JSM (issue history), ServiceNow (audit log), Camunda (history service).

## Considered Options

- **(A)** Events are mutable via PATCH or DELETE
- **(B) ✓** Events are never POST'd, PATCH'd, or DELETE'd via the API after creation

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
