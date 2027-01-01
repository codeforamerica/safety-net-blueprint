---
description: "ExternalServiceCall carries no PII; adapters use system credentials to fetch sensitive fields from the source domain"
status: accepted
---

# No PII in request payload

## Context and Problem Statement

Whether the ExternalServiceCall submission includes PII input data (SSN, name, date of birth), or whether adapters retrieve sensitive fields themselves from the source domain.

## Decision Drivers

- Including SSN and other PII in the ExternalServiceCall request body would encode sensitive field schemas into the blueprint contract and route PII through the Data Exchange API surface unnecessarily.
- The `requestingResourceId` + the resource type declared in the service catalog (Decision 14) gives the adapter everything needed to call the source domain API and retrieve sensitive fields.
- ServiceNow Integration Hub and Cúram Data Hub both follow this pattern — the calling process passes a record reference; the integration layer retrieves data as needed using system credentials.
- Keeping PII out of the request body means the ExternalServiceCall resource itself (returned by GET) contains no sensitive fields — only lifecycle state and identifiers.
- Adapters are trusted system actors deployed by the state, with system-level credentials scoped to read the source domain APIs they need. No dedicated PII endpoint is required; adapters call the same standard API endpoints that other consumers use, governed by access control.

## Considered Options

- **(A)** PII inline — request body includes SSN, name, DOB, and other service-specific input fields. PII flows through the Data Exchange contract surface; blueprint spec encodes sensitive field schemas.
- **(B) ✓** No PII in request body — submission carries `serviceId`, `requestingResourceId`, and optionally `callMode` and `data`; adapters use system credentials to fetch sensitive fields from the source domain using `requestingResourceId` and the resource type from the service catalog.

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
