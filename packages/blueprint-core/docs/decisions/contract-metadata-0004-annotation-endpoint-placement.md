---
description: "Domain-scoped initially; platform-level is a future option"
status: superseded by contract-metadata-0011
---

# Annotation endpoint placement

## Context and Problem Statement

Whether the runtime annotation endpoint belongs at the domain level
(`/intake/annotations`) or at the platform level (`/platform/annotations?domain=intake`).

## Decision Drivers

- Annotations always belong to a domain — `intake-annotations.yaml` annotates elements in intake
  contract artifacts. The domain-scoped URL is consistent with how other intake endpoints are
  namespaced and makes the ownership clear.
- A platform-level endpoint would be more consistent with the policy registry
  (`/platform/registry/platform/policies`) and would enable cross-domain annotation queries from a single
  endpoint. Collibra and Apache Atlas both expose lineage and classification data through a single
  platform-level API regardless of which domain or schema the asset belongs to — a pattern that
  supports compliance dashboards and cross-domain reporting.
- No cross-domain annotation use case has been identified yet. The domain-scoped placement is
  sufficient for known use cases (caseworker review UX, compliance reporting per domain).

## Considered Options

- **(A)** Platform-level: `/platform/annotations?domain=intake`
- **(B)** ✓ Domain-scoped: `/intake/annotations` — consistent with domain ownership; simpler for
  the initial implementation.

## Decision Outcome

Chosen option: B (initial assertion; subject to revision).

## More Information

**Deferred:** If a cross-domain use case emerges, revisit this placement. Moving from domain-scoped
to platform-level is a breaking change to the API surface.

From [contract-metadata](../concepts/contract-metadata.md).
