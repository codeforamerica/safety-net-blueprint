---
description: "No annotations endpoint: apps read annotations from the generated TypeScript client, and the Explorer shows them; registries are served by the platform"
status: accepted
---

# Annotations reach apps through the generated client

## Context and Problem Statement

How an app reads a domain's annotations at runtime.
[Decision 4](contract-metadata-0004-annotation-endpoint-placement.md) chose
where an annotations endpoint would go: in the domain's API, at
`/intake/annotations`, not the platform's. The alternative is no endpoint, with
the generated TypeScript clients carrying each domain's annotations.

## Decision Drivers

- Annotations don't change while a deployment runs: they're fixed when the
  contracts are built, overlays included. Fetching them at runtime returns the
  same answer every time.
- An app built on the generated client already has them, with their types,
  and needs no request.
- Filtering annotations, such as by program, is done in the client
  ([Decision 9](contract-metadata-0009-annotation-filtering-is-a-client-side-concern.md)).
- Registry entries are different: the platform serves every registry from its
  files ([Platform Decision 2](platform-0002-registries-are-served-from-their-files.md)),
  so an app can look up a policy's citation that an annotation cites by id.

## Considered Options

- **(A)** An annotations endpoint in each domain's API, as Decision 4 chose.
- **(B)** An annotations endpoint on the platform, for every domain.
- **(C) ✓** No endpoint. `blueprint-generate-ts-clients` compiles each domain's
  annotations into its client, and the Explorer shows them.

## Decision Outcome

Chosen option: C. Each domain's client exports `Annotations`, a typed
`as const` object with one sub-object per section, such as
`tickets.Annotations.schema['ticket.reporterEmail']`. The Explorer shows each
context's annotations on its Annotations tab, and the registries with where
each entry is cited. This replaces
[Decision 4](contract-metadata-0004-annotation-endpoint-placement.md).

### Consequences

An app that doesn't use the generated TypeScript client, such as one in
another language, reads the annotation files from the built contracts. A
change to annotations reaches an app when the app is rebuilt with the new
client.

## More Information

From [contract-metadata](../concepts/contract-metadata.md).
