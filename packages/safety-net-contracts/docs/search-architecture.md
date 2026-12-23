---
description: "One search across people, cases, applications, tasks and appointments."
---

# Search (Cross-Cutting)

## Overview

Search is cross-cutting because it spans people, cases, applications, tasks and appointments — caseworkers need a single search bar to find people, cases, applications, tasks and appointments without knowing which resource type to look for.

The Platform domain serves it at `GET /search`, in `platform-openapi.yaml`. It takes the shared `q`, `limit` and `offset` [list parameters](../../blueprint-core/docs/conventions/resources.md#list-endpoints), and `types` to search only some resource types: `person`, `case`, `application`, `task`, `appointment`.

## Key Architectural Decisions

### REST over GraphQL

A `GET /search` endpoint follows the same paradigm as every other API in the blueprint. GraphQL would introduce a second query paradigm and a separate toolchain (schema stitching, resolvers, client libraries). Search is simple query-in, list-out — REST handles that well.

### Uniform result shape over polymorphic

Each result has the same shape (`id`, `type`, `title`, `url`, `attributes[]`, an optional relevance `score`, `createdAt`, `updatedAt`) regardless of resource type. The alternative — polymorphic results where each type returns its own schema — would require clients to maintain per-type rendering logic, and adding a new searchable resource type would require client code changes.

With the uniform shape, clients render any result type the same way — the backend maps each resource into the same `SearchResult` structure, and clients render the `attributes` array without knowing what they contain. A new resource type is added to `SearchResultType` with an [overlay](../../blueprint-core/docs/guides/overlay-guide.md).

### Typed attributes

Each attribute carries a `field` (machine-readable key like `dob`, `status`), a `value` (the display value, pre-formatted as a string), an optional `label` (human-readable display name like "Date of Birth"), and a `type` hint (`string`, `date`, `currency`) so clients can format dates and currency (e.g., render dates in the user's locale). Clients that need custom display names key off `field`; clients that just want a default label use `label` as-is.

### Title mapping left to implementers

The `title` field on each search result is a display string — but the spec intentionally does not prescribe which field from each resource type maps to it. Different implementations may have different conventions (e.g., a state that uses case numbers prominently vs. one that leads with client names).

For example, a person result might use the full name ("Jane Smith") while a case result might use the case number ("CASE-2026-00142"). Implementers choose the most useful display value for their context.

### Facets included in response

Any search UI needs per-type counts to show "People (12) | Cases (5) | Applications (3)" filter tabs. Including `facets` (a `type` and `count` for each) in the response avoids a separate counting request.

## Alternatives Considered

| Approach | Trade-off |
|----------|-----------|
| **GraphQL search query** | Second paradigm and toolchain; search is simple query-in/list-out |
| **Polymorphic results** (per-type schemas) | Clients need per-type rendering; adding resource types requires client changes |
| **Untyped attributes** (field + value only) | Clients can't format dates and currency; every value is plain text |

## Future Considerations

- **Result highlighting** — Return match positions so clients can highlight search terms in results
- **Autocomplete** — A `GET /search/suggest` endpoint for type-ahead suggestions as the user types
- **Title mapping** — Saying in the contract which field each resource type's `title` comes from, for example in an extension on `SearchResultType` or in search configuration

## Related Documents

| Document | Description |
|----------|-------------|
| [Platform API Spec](../src/domains/platform/platform-openapi.yaml) | OpenAPI specification, including `/search` |
| [Domain Design](concepts/domain-design.md) | Search section in the domain overview |
