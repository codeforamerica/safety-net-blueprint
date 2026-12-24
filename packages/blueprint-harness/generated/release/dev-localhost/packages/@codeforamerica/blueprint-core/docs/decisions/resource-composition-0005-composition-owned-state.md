---
description: "State resources tracking composition-level progress are declared within the composition config and generated alongside the composite endpoints."
status: accepted
---

# Composition-owned state

## Context and Problem Statement

Whether state resources that track composition-level progress should be declared within the composition config and generated alongside the composite endpoints, or defined as independent resources in the OpenAPI spec.

Review workflows require per-section state tracking — which sections are complete, notes, flags. The original approach was a standalone CRUD resource with hand-authored paths, schema, and handlers. Its relationship to the composition's section structure was enforced by convention only: a client could write a state record for a section that did not exist in the composite.

## Decision Drivers

- Declaring state within the composition ties its lifecycle to the composition's structure: adding a section automatically makes state endpoints available for that section; the generated URL structure enforces that state is only accessible per section, preventing orphaned records.
- Independent CRUD resources are more flexible — any client can write to them, relationships by convention, cross-section aggregation possible.
- Co-locating state ensures the composition is a complete interface contract: read paths, write paths, and state tracking all from one config.

## Considered Options

- **(A)** Independent CRUD resource — flexible; independently evolvable; section relationship by convention
- **(B) ✓** Declared in composition config — section structure enforced by generated URLs; state co-located with composite; cross-section aggregation not generated

## Decision Outcome

Chosen option: B.

Composition-owned (B). The generated URL structure enforces the compositional relationship; co-location ensures they evolve together.

## More Information

From [resource-composition](../concepts/resource-composition.md).
