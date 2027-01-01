---
description: "Each section gets its own path entry; enables per-section sort configuration via `x-sortable`."
status: accepted
---

# Static per-section panel paths

## Context and Problem Statement

Whether sectionView panel endpoints are generated as one static path per section (e.g., `/review/income`, `/review/contact`) or as a single parameterized path (`/review/{section}`).

## Decision Drivers

- A single parameterized path (`/review/{section}`) produces one OpenAPI path entry shared across all sections. This means all sections would share the same operation definition — including sort configuration. Different sections expose fundamentally different resource types with different sortable fields; a shared path cannot express that.
- Static paths (one per section) produce one OpenAPI path entry per section, each with its own operationId. This lets `x-sortable` be declared per section — the income section can expose `[memberId, type, amount, frequency]` as sortable fields while the contact section exposes none.
- Static paths are consistent with how the rest of the blueprint's resource endpoints work — no other blueprint endpoint uses a path param to select among heterogeneous resource types.
- Generated client functions are section-specific (`getApplicationReviewIncomeSection`) rather than generic (`getApplicationReviewSection`), making the API surface self-documenting and type-safe without needing a runtime section discriminator.

## Considered Options

- **(A)** Single parameterized path `/review/{section}` — one OpenAPI entry; no per-section sort config; generic client function
- **(B) ✓** One static path per section — per-section operation definitions; enables `x-sortable` per section; section-specific client functions

## Decision Outcome

Chosen option: B.

Static (B). Per-section sort configuration requires distinct path entries. Static paths are also consistent with the rest of the blueprint's resource endpoint conventions.

## More Information

From [resource-composition](../concepts/resource-composition.md).
