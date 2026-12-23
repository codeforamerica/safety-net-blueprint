---
description: "`data` field is polymorphic on `serviceType`; per-service-type input schema components in OpenAPI, mirroring result schemas (Decision 7)"
status: accepted
---

# Per-service input schemas

## Context and Problem Statement

How non-PII, per-call context fields (e.g., which programs to check, a check date) are passed to adapters and validated.

## Decision Drivers

- Some external service calls require per-call configuration that varies by invocation and cannot be inferred from the requesting resource alone. For example, a citizenship check might cover only SNAP eligibility for one call, and both SNAP and Medicaid for another.
- These fields are not PII — they are configuration flags or context parameters. Putting them in the request body does not violate the Decision 13 constraint.
- ServiceNow spoke actions define typed input fields per action in the spoke definition; Cúram integration frameworks support typed input attributes per exchange type. Both define input schemas at the service type level, not inline per-call.
- Decision 7 defines per-service-type result schemas as OpenAPI components, discriminated by `serviceType`. The same pattern applied to input schemas keeps the full contract surface (request and result) in the OpenAPI spec rather than split across the spec and the service config.
- The codebase already uses a polymorphic field pattern (`subjectId` + `subjectType`) where a field's schema varies based on a sibling type discriminator. The `data` field follows this same pattern: `serviceType` on the ExternalServiceCall is the discriminator; per-service-type input schema components define what `data` contains for each type.

## Considered Options

- **(A)** Open `data` object only — callers pass any fields in a freeform object; no schema validation. Adapters discover what fields are available without a contract.
- **(B)** Per-service `inputSchema` in service config — documented alongside deployment config in `data-exchange-config.yaml`. Input schemas are not discoverable via the OpenAPI spec; tooling cannot validate them.
- **(C) ✓** Per-service-type input schemas as OpenAPI components — ExternalServiceCall has a `data` field whose schema is polymorphic on `serviceType`, with per-service-type input schema components (e.g., `FdshSsaInputData` to specify which sub-components to request, `SsaIevsInputData` to specify which response record types to include) defined in the OpenAPI spec. Callers read the component for their service type to know what fields are valid. Mirrors Decision 7 for result schemas and the existing polymorphic field pattern.

## More Information

**Customization:** States extend per-service-type input schemas via OpenAPI overlay to add state-specific non-PII input fields their adapters accept.

From [data-exchange-architecture](../data-exchange-architecture.md).
