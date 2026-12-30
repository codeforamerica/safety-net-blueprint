---
description: "Workflow references Data Exchange's ExternalService/ExternalServiceCall; it has no VerificationSource"
status: accepted
---

# Workflow uses Data Exchange's ExternalService, not a VerificationSource

## Context and Problem Statement

Whether Workflow needs its own VerificationSource entity alongside the Data Exchange domain.

## Decision Drivers

- A VerificationSource would be a registry of external verification APIs within the Workflow domain.
- Data Exchange's ExternalService catalog fills exactly this role at the platform level rather than the workflow level.
- Maintaining both would create two registries of external services with overlapping purpose.

## Considered Options

- **(A)** A VerificationSource entity in Workflow as a domain-specific reference
- **(B) ✓** No VerificationSource; Workflow's VerificationTask references ExternalServiceCall records from Data Exchange

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
