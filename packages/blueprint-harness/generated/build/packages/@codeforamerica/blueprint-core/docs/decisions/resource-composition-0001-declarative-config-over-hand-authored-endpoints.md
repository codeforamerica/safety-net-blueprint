---
description: "A generic runtime executing against config — the GraphQL model applied server-side — replaces per-consumer endpoint code and eliminates BFF proliferation."
status: accepted
---

# Declarative config over hand-authored endpoints

## Context and Problem Statement

Whether composite views are defined as hand-authored OpenAPI paths and per-consumer assembly handlers, or as declarative YAML configs executed by a generic runtime.

The original review-context endpoint was hand-authored: the OpenAPI path was written directly in `intake-openapi.yaml`, and the mock server had a dedicated handler that queried each sub-resource manually. Three artifacts — the OpenAPI path, the server handler, and the integration tests — had to be updated in lock-step whenever the composite changed. Every new composite view required the same three-artifact work. Salesforce and ServiceNow both use configuration-driven composite assembly in their case management products rather than per-view handler code; the blueprint's hand-authored approach had no equivalent scaling path.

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
