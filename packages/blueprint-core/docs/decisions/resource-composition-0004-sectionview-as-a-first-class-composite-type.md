---
description: "Section index defaults to link-only — a navigation surface — with panel paths derived from section keys."
status: accepted
---

# sectionView as a first-class composite type

## Context and Problem Statement

Whether the named-section navigation pattern — a set of heterogeneous, independently addressable sections accessible via an index — should be a first-class composite type with generated structure, or assembled manually from views.

Benefits review workflows, interview flows, and multi-step case management screens share a common structure: a parent record (an application, a case) has several named sections, each backed by a different resource type, each individually addressable. Without a first-class type for this pattern, every domain implementing it would need to hand-assemble the section navigation from views — manually declaring a section index endpoint, per-section endpoints, a section enum, and section-scoped state paths.

## Decision Drivers

- A view assembles resources but has no concept of named sections. Implementing a section navigation surface from views requires the consuming client to invent and maintain the section structure — it cannot be read from the API.
- Carving out `sectionView` as a named type lets the framework generate the full section contract from a single config: section index, per-section panel paths, a generated sections enum, and section-scoped state endpoints. Adding a section in config is sufficient — no additional endpoint declarations, no enum update, no state path wiring.
- The named-section pattern is common across case management vendors: ServiceNow's tabbed workspaces, Salesforce's multi-step Screen Flows, IBM Curam's section-based evidence pages all express a structurally similar concept. Making it a first-class type positions the blueprint's API surface to be legible to implementors familiar with those platforms.
- Making it a type also makes the section structure machine-readable and discoverable from the API — clients read the section index to understand what sections exist and where they live, rather than relying on out-of-band documentation.

## Considered Options

- **(A)** Manual assembly from views — maximum flexibility; no framework support; each domain reimplements section navigation; section structure not discoverable from the API
- **(B) ✓** `sectionView` as a named composite type — section index, panel paths, sections enum, and state endpoints generated from config; section structure machine-readable and API-discoverable

## Decision Outcome

Chosen option: B.

First-class type (B). The pattern is common enough across domains and vendors to warrant framework support. Generated structure eliminates per-domain reimplementation and makes section contracts machine-readable.

## More Information

From [resource-composition](../concepts/resource-composition.md).
