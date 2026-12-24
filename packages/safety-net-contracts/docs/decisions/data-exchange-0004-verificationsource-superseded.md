---
description: "Workflow's planned VerificationSource is replaced by ExternalService/ExternalServiceCall"
status: accepted
---

# VerificationSource superseded

## Context and Problem Statement

Whether Workflow's planned VerificationSource entity is still needed alongside the Data Exchange domain.

## Decision Drivers

- VerificationSource was planned as a registry of external verification APIs within the Workflow domain.
- Data Exchange's ExternalService catalog fills exactly this role at the platform level rather than the workflow level.
- Maintaining both would create two registries of external services with overlapping purpose.

## Considered Options

- **(A)** Keep VerificationSource in Workflow as a domain-specific reference
- **(B) ✓** Remove VerificationSource; Workflow's VerificationTask references ExternalServiceCall records from Data Exchange instead

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
