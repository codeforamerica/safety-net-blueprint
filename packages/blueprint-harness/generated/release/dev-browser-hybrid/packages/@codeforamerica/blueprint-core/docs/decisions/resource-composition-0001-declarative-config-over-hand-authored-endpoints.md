---
description: "A generic runtime executing against config — the GraphQL model applied server-side — rather than per-consumer endpoint code or a growing number of BFFs."
status: accepted
---

# Declarative config over hand-authored endpoints

## Context and Problem Statement

Whether composite views are defined as hand-authored OpenAPI paths and per-consumer assembly handlers, or as declarative YAML configs executed by a generic runtime.

A hand-authored composite endpoint, such as a review context for an application, has its OpenAPI path written directly in `intake-openapi.yaml` and a dedicated mock server handler that queries each sub-resource manually. Three artifacts — the OpenAPI path, the server handler, and the integration tests — must be updated in lock-step whenever the composite changes. Every new composite view requires the same three-artifact work. Salesforce and ServiceNow both use configuration-driven composite assembly in their case management products rather than per-view handler code; a hand-authored approach has no equivalent scaling path.

## Decision Drivers

- Hand-authored endpoints are explicit and self-contained: a reader sees exactly what the endpoint does without understanding a framework.
- Declarative config collapses the three synchronized artifacts into one source of truth. When a section is added, the spec overlay, runtime assembly, and write-path links update together from the same change.
- A standalone BFF service achieves the same consumer-tailoring goal but requires its own contract, its own deployment surface, and ongoing maintenance independent of the underlying domain contracts — compounding drift risk rather than eliminating it.
- The design explicitly applies GraphQL's core idea: a generic runtime executes against a schema declaration rather than bespoke code per consumer. Unlike GraphQL, the declaration is fixed in config at design time rather than client-driven at query time — states control what each consumer receives.

## Considered Options

- **(A)** Hand-authored — explicit; no framework; three synchronized artifacts per composite; each new screen requires development work
- **(B) ✓** Declarative config — single source of truth; generic runtime generates the OpenAPI overlay and assembles responses; new views are config changes, not development projects

## Decision Outcome

Chosen option: B.

Declarative (B). The drift risk between spec and handler is structural under option A; the BFF alternative trades that risk for service proliferation.

## More Information

From [resource-composition](../concepts/resource-composition.md).
