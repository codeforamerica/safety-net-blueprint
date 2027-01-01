---
description: "Consumers filter by annotation dimension using the TypeScript annotation export; no server-side annotation filter parameter."
status: accepted
---

# Annotation filtering is a client-side concern

## Context and Problem Statement

Whether filtering by annotation dimension (e.g. showing only elements relevant to a given program) should be handled server-side via a query parameter, or by consumers using the annotation export.

## Decision Drivers

- Annotation metadata is static — `programs: [snap, medicaid]` on a schema element never changes between requests or callers. A server-side filter on static metadata adds no efficiency over client-side filtering.
- The TypeScript annotation export gives consumers direct access to annotation data. Filtering on it is a local operation against data already in scope.
- Authorization-level data access (FTI, PHI) is governed by access control at the resource level — not annotation-based filtering in the API layer.

## Considered Options

- **(A)** Server-side annotation filter parameter — query param resolved against the annotation file at request time
- **(B) ✓** Client-side filtering using the TypeScript annotation export — no server-side annotation filter parameter

## Decision Outcome

Chosen option: B.

B. Consumers filter using the TypeScript annotation export. Annotation metadata is static; server-side filtering adds no value and duplicates logic the client already has.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
