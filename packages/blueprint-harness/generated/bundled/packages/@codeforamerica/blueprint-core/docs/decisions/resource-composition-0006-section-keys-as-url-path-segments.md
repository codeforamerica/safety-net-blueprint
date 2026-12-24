---
description: "Panel paths are derived from section key names; no separate path declaration per section."
status: accepted
---

# Section keys as URL path segments

## Context and Problem Statement

Whether panel endpoint paths should be derived automatically from section keys, or declared explicitly in each section definition.

A sectionView composition has N sections, each needing a panel endpoint. Each could declare its own `path:` or have it derived from its config key.

## Decision Drivers

- Using the section key as the URL segment makes section names part of the API surface — a deliberate choice that keeps the config and URL contract unified. A section named `identity` in config is at `/review/identity` in the API; renaming it changes both together.
- Auto-derivation removes N redundant declarations. Explicit declarations would allow key and URL to diverge — creating a maintenance surface where they drift independently.
- Once section names are URL-visible, they appear consistently across the full section contract: panel paths, state endpoint paths, the generated sections enum, and filter contexts (`$section.name`). Explicit path declarations would break that consistency.

## Considered Options

- **(A)** Explicit `path:` per section — key and URL can diverge; redundant declarations for the common case; section names not necessarily URL-visible
- **(B) ✓** Derived from section key — section names become the URL segment; config and URL stay unified; no extra declarations

## Decision Outcome

Chosen option: B.

Auto-derived (B). Making section names the URL segment is a deliberate choice to keep the section contract unified — config key, panel path, state path, and enum all use the same name.

## More Information

From [resource-composition](../concepts/resource-composition.md).
