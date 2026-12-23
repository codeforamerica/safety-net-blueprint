---
description: "Resource type declared in the ExternalService catalog entry; callers pass only `serviceId` and `requestingResourceId`"
status: accepted
---

# Resource type in service config

## Context and Problem Statement

Whether adapters infer the resource type to fetch from the service catalog, or whether callers must pass it explicitly with each ExternalServiceCall submission.

## Decision Drivers

- A bare `requestingResourceId` UUID gives adapters no type information — they cannot construct the source domain API call without knowing whether the resource is an ApplicationMember, a Task, or something else.
- Federal services map predictably to resource types: FDSH, IEVS, SAVE, and SSA all operate on member-level records (`intake/applications/members`). Requiring callers to pass this per-call is boilerplate with no flexibility benefit.
- ServiceNow spoke actions declare the target record type (`table`) in the action configuration, not per-invocation. Cúram integration events include entity type as a formal attribute of the exchange specification, not the runtime request. Both treat resource type as a catalog-level concern.
- If a state-specific service operates on a different resource type, they declare it in their overlay service config entry — no per-call change is needed.

## Considered Options

- **(A)** Caller passes resource type — `requestingResourceType` field on each ExternalServiceCall submission. Flexible per-call but adds boilerplate for the common case where a service always operates on one type.
- **(B) ✓** Service config declares resource type — each ExternalService entry includes `requestingResourceType`; adapters look it up from the catalog. Callers pass only `serviceId` and `requestingResourceId`.

## More Information

**Customization:** States overlay `data-exchange-config.yaml` to set the `requestingResourceType` appropriate for their service configuration. State-specific services may operate on different resource types than the baseline federal service entries.

From [data-exchange-architecture](../data-exchange-architecture.md).
