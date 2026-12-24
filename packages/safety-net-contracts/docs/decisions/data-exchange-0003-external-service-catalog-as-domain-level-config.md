---
description: "Blueprint defines federal service entries and schema in `data-exchange-config.yaml`; states overlay with their endpoint config and add state-specific services"
status: accepted
---

# External service catalog as domain-level config

## Context and Problem Statement

How the ExternalService catalog is defined, where it lives, and how states add their own entries.

## Decision Drivers

- Specific external service endpoints and credentials are state-specific — they cannot be defined in the blueprint's OpenAPI spec without exposing production configuration or requiring states to put credentials in the spec.
- The schema for service entries (service type, call mode, program scope) is consistent across all states and can be defined at the blueprint level.
- Known federal services (IRS, SSA, USCIS SAVE, state wage databases) are used by every state — the blueprint can define these entries with placeholder endpoint config that states fill in via overlay, giving states a concrete model to follow when adding state-specific services.
- ServiceNow Integration Hub Spokes, Cúram's external interface definitions, and Salesforce Named Credentials are all defined as deployment-time configuration, not as runtime data created via API.
- The global config overlay (`config.yaml`) is for cross-cutting API style preferences — not a fit for a domain-specific service registry.

## Considered Options

- **(A)** OpenAPI spec examples — catalog entries as example data in the OpenAPI spec. Conflates API schema with runtime configuration; exposes deployment-sensitive URLs in the spec.
- **(B)** Global config overlay — add a `services` section to `config.yaml`. Conflates cross-cutting API style preferences with domain-specific service registry data.
- **(C) ✓** Domain-level config file — `data-exchange-config.yaml` with JSON Schema validation; overlayable; follows the same artifact pattern as other domain config files.

## More Information

**Customization:** States overlay `data-exchange-config.yaml` to add their endpoint configuration to the blueprint-defined federal service entries and to add any state-specific services.

From [data-exchange-architecture](../data-exchange-architecture.md).
