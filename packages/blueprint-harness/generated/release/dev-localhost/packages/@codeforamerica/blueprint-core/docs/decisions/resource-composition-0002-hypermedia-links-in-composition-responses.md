---
description: "First use of `_links` in the blueprint — composition responses surface write paths to assembled sub-resources, opt-in per node."
status: accepted
---

# Hypermedia links in composition responses

## Context and Problem Statement

Whether composition responses should include `_links` pointing to write paths for the underlying sub-resources — the first use of hypermedia links in the blueprint.

Prior to the composition pattern, no API in the blueprint returned `_links`. Composition responses assemble data from multiple sub-resources, each with its own independent write endpoints. Without surfacing those endpoints in the response, consumers must know or hardcode write URLs — meaning the composition alone is not a sufficient interface contract for its consumers. A client needs to know where to submit edits for each assembled resource without that knowledge being hand-wired in.

## Decision Drivers

- The composition config already knows every sub-resource and its spec-declared endpoint. Generating links from that config costs nothing and makes the composition self-describing.
- Introducing links in composition responses keeps the scope narrow: links appear where they add clear structural value — a composite that assembles multiple independent write surfaces — rather than as a global convention applied everywhere.
- A front end consuming a `sectionView` composition's index and panel responses can enumerate steps, pre-populate fields, and route edits entirely from those responses without any additional path knowledge.
- RFC 5988 / HAL conventions are established in commercial case management APIs (Salesforce, ServiceNow) and REST best practices. `links: true` is opt-in per node, not a global default.

## Considered Options

- **(A)** No links — clients know write paths from the spec or hardcode them; composition responses are read-only views
- **(B) ✓** `links: true` on nodes generates `_links.self` per item — composition responses include the write paths for each assembled resource; opt-in per node

## Decision Outcome

Chosen option: B.

Include links (B). The composition is the right place to introduce links because it is the first surface where a single response assembles multiple heterogeneous write paths.

## More Information

From [resource-composition](../concepts/resource-composition.md).
