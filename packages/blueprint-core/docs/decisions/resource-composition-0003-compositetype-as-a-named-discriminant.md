---
description: "Explicit `compositeType` field selects assembly behavior rather than inferring it from config shape."
status: accepted
---

# compositeType as a named discriminant

## Context and Problem Statement

Whether the composition config should use an explicit `compositeType` field to select assembly behavior, or whether different behaviors should be inferred from config shape.

The composition pattern supports three assembly behaviors: a `view` returning assembled resource data at a single endpoint, and `sectionView` generating an index plus per-section panel endpoints, and `editable` taking a JSON Patch as well as answering reads. These require different OpenAPI generation and assembly logic.

## Decision Drivers

- Inference from config shape is fragile: any heuristic (e.g., "has `sections:`") becomes a constraint on future config evolution. A new composite type would require a new inference rule with risk of ambiguity.
- An explicit `compositeType` field is self-documenting and extensible: new types can be added without touching inference logic.
- Omitting `compositeType` for a view avoids noise in the simplest case — `view` is the default.

## Considered Options

- **(A)** Infer from config shape — no explicit type field; simpler for simple configs; fragile as the schema evolves
- **(B) ✓** Explicit `compositeType` field — `compositeType: sectionView` or `editable`; omit for `view`; extensible, no inference ambiguity

## Decision Outcome

Chosen option: B.

Explicit discriminant (B). Inference is fragile and limits extensibility.

## More Information

From [resource-composition](../concepts/resource-composition.md).
