---
description: "Composition endpoints support the state's configured search, pagination, and sort params — consistent with other list endpoints."
status: accepted
---

# Runtime filtering via standard search params

## Context and Problem Statement

Whether composition panel and index endpoints support runtime filtering and search, and if so, how.

## Decision Drivers

- Panel endpoints return assembled item lists — structurally the same shape as other list endpoints in the blueprint. Consistency means supporting the same search, pagination, and sort params.
- Instance-level filtering (e.g. "items where a field matches a value") depends on resource state at request time. The blueprint's search param expresses this naturally and is already understood by states that configure a search backend.
- Annotation-based filtering (e.g. program relevance) is a client-side concern — see the [Contract Metadata](../concepts/contract-metadata.md) architecture doc.
- Panel endpoints span assembled fields from potentially multiple resources. States configuring a search backend for composition endpoints need to handle indexing across the assembled field set.
- Composition nodes support structural `filter:` expressions for assembly rules that always apply regardless of how the endpoint is queried. These are not exposed as query parameters and are distinct from runtime search.

## Considered Options

- **(A)** No search params — composition endpoints are fixed, unfiltered reads
- **(B) ✓** Standard search, pagination, and sort params — consistent with all other list endpoints; search capability is state-configured

## Decision Outcome

Chosen option: B.

B. Consistency with list endpoints; states already configure a search backend for their resource endpoints.

## More Information

From [resource-composition](../concepts/resource-composition.md).
