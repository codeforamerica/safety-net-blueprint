---
description: "Three sections map to artifact types: schema, operations, events"
status: superseded by contract-metadata-0010
---

# Annotation file sections

## Context and Problem Statement

How to organize annotations within a domain annotation file — whether to
use a flat map of all elements or separate sections by artifact type, so the validator knows which
contract artifact to resolve each key against.

## Decision Drivers

- Field-level annotations cover data sensitivity and program requirements on individual fields, but
  regulatory compliance also applies to actions and events. The filing date requirement (7 CFR §
  273.2) governs when the `submit` operation occurs — that is a property of the operation, not of
  any individual field it touches. Similarly, an event like `intake.application.submitted` carries
  regulatory significance for downstream consumers that cannot be derived from its payload fields
  alone. Limiting annotations to the `schema` section would make operation-level and event-level
  compliance invisible to tooling.
- Apache Atlas distinguishes between entity types when attaching classifications: a classification
  can be attached to a Table, a Column, or a Process entity, each resolved against a different
  metadata store. This is the closest analogue to the blueprint's three artifact types — each
  section resolves against a different contract artifact file, enabling targeted validation.
- FHIR uses a flat extension model: every element in a resource can carry extensions identified by
  canonical URL. FHIR does not distinguish between field and operation extensions because FHIR
  resources are data structures, not API contracts. The blueprint's contracts span three distinct
  artifact types (OpenAPI schemas, state machines, AsyncAPI events), which require separate
  resolution logic — a flat map without sections would make the validator unable to determine which
  artifact to check a key against.
- NIEM separates element-level from message-level metadata at the schema layer — structurally
  similar to the `schema` vs. `operations` split.
- No vendor system groups state machine actions and API path operations as the same annotatable
  element. This is a blueprint-specific design choice that follows from how the blueprint works:
  state machines generate path operations, so `submit` as an action and `POST /applications/{id}/submit`
  as a path are the same behavioral event from a regulatory perspective. Annotating them separately
  would create duplicate annotations with identical content.

## Considered Options

- **(A)** Flat map of all elements with type prefixes (`schema:ApplicationMember.ssn`).
- **(B)** ✓ Three top-level sections: `schema`, `operations`, `events`.

## Decision Outcome

Chosen option: schema / operations / events.

`operations` covers both state-machine-driven operations (keyed by action ID) and
non-state-machine path operations (keyed by operationId). State machine actions and their
generated path operations share a key because they represent the same behavioral event. This is a
blueprint-specific grouping with no direct vendor equivalent.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
