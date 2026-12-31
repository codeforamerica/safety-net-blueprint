---
description: "Shared schemes in components, chosen per state and environment; the build requires them on every domain API"
status: accepted
---

# API security declarations

## Context and Problem Statement

Where `security:` declarations live and how they are applied to
domain API specs.

## Decision Drivers

- OpenAPI 3.0 best practice: security schemes defined once in `components/securitySchemes`;
  applied at the spec level (all operations inherit) or overridden per operation.
- Declaring `security: - bearerAuth: []` at the spec level in each domain spec makes
  enforcement explicit in the contract, visible in generated documentation, and enforced by
  generated clients.
- A shared base spec (option C) is non-standard and increases tooling complexity without
  benefit.

- The scheme differs by state and by environment. A requirement written into each domain spec
  by hand names one scheme, and changing it means editing every spec.
- OpenAPI reads a requirement's scheme names from the same document's
  `components.securitySchemes`, so each spec needs a `$ref` to the shared schemes too.

## Considered Options

- **(A)** Shared scheme in `components/security-schemes.yaml`; `security: - bearerAuth: []`
  written at the top of each domain spec; operation-level overrides for endpoints using
  different auth
- **(B)** Security scheme declared independently in each domain spec (no shared component)
- **(C)** Global security in a shared base spec that all domain specs reference
- **(D)** ✓ Shared schemes in `components/security-schemes.yaml`, which a state and each
  environment change with overlays; release adds `security` and the `$ref`s to every domain
  spec, once, from the schemes the release has. Operation-level `security` still
  overrides it.

## Decision Outcome

D. A, written by hand, can't follow a state's or an environment's choice of
scheme. D keeps one place to change, and the built specs, generated docs and clients all
show what a caller must send. The framework's default scheme is the `X-Caller-Id` header, which
the mock server accepts, so a set that doesn't overlay it needs no other setup.

## More Information

From [identity-access](../concepts/identity-access.md).
