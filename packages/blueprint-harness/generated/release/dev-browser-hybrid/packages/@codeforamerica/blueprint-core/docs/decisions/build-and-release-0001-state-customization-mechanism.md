---
description: "OpenAPI Overlay Specification over allOf inheritance, separate specs per state, or config-driven variants"
status: accepted
---

# State customization mechanism

## Context and Problem Statement

How states customize base contracts for their jurisdiction — enum values, additional fields, terminology differences, state-specific schemas — without forking the base repository.

## Decision Drivers

- Safety net programs are 90%+ identical across states. The variation is real but proportional: a few enum values, a handful of state-specific fields, occasionally a fundamentally different schema for one resource.
- Any approach that requires states to maintain parallel copies of largely-identical specs creates a long-term maintenance burden — base fixes must be applied N times, and states drift apart.
- The OpenAPI Overlay Specification (v1.0.0, 2024) provides a standard declarative format for surgical modifications. Overlay actions target JSONPath expressions in base specs; changes are proportional to actual differences; overlays are auditable diffs. This is the pattern Redocly, Bump.sh, and other tooling vendors have aligned around.
- The blueprint extends the standard with actions of its own (`replace`, `add`, `rename`, and `append`, which an overlay doesn't need, since `update` adds to arrays as the standard has it) and lets an overlay name the one file it changes with `extends` or the one context with `x-domain`; an action that matches several documents stops the build rather than applying to each. Build output is standard OpenAPI that works with any downstream tool.

## Considered Options

| Option | Considered | Chosen |
|--------|------------|--------|
| Fork per state | Yes | No |
| `allOf` schema inheritance | Yes | No |
| Separate specs per state in one repo | Yes | No |
| Config-driven variants (custom format) | Yes | No |
| OpenAPI Overlay Specification | Yes | **Yes** |

*Reconsider if:* A state needs customizations that can't be expressed as JSONPath modifications (e.g., wholesale restructuring of domain organization), or if the Overlay Specification tooling ecosystem fails to mature.

## More Information

From [build-and-release](../concepts/build-and-release.md).
