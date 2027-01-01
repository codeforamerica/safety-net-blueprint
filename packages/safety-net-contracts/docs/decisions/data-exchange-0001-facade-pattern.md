---
description: "Other domains call Data Exchange; Data Exchange calls external services"
status: accepted
---

# Facade pattern

## Context and Problem Statement

Whether other domains call external services directly, or through a dedicated Data Exchange domain.

## Decision Drivers

- IBM Cúram has a dedicated "Data Hub" that mediates all external data requests — program domains call the hub, not external systems directly.
- ServiceNow's Integration Hub is a distinct domain with its own API surface; workflows call Integration Hub actions.
- MITA 3.0 defines "Data Exchange" as a separate business area from Eligibility and Case Management.
- Salesforce Government Cloud uses Integration Procedures as a centralized orchestration layer for external calls.
- Direct calls from each domain would scatter external service credentials, retry logic, and call history across every domain, with no portable contract surface for states to develop against or mock.

## Considered Options

- **(A)** Direct — each domain calls external services itself, with its own adapter and call history
- **(B) ✓** Facade — Data Exchange mediates all calls; domains call Data Exchange endpoints; states implement adapters behind those endpoints

## More Information

**Customization:** States implement adapters that back the Data Exchange endpoints with their specific service configurations. The contract surface (endpoints, schemas, events) is defined by the blueprint.

From [data-exchange-architecture](../data-exchange-architecture.md).
