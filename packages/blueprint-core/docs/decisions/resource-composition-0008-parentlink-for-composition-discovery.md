---
description: "`_links.<compositionId>` injected into parent resource responses — clients navigate via links rather than hardcoding paths."
status: accepted
---

# parentLink for composition discovery

## Context and Problem Statement

How API consumers discover that a parent resource has an associated composite view, without needing out-of-band knowledge of endpoint paths.

## Decision Drivers

- Hardcoded paths in clients create maintenance overhead when endpoint paths change and are not visible in the API response itself.
- `_links` follows the RFC 5988 hypermedia convention used by HAL and JSON:API. Salesforce and ServiceNow REST APIs both return related resource links in their responses, enabling clients to navigate relationships without hardcoded path knowledge.
- `parentLink: true` is opt-in per composition — not all composites need to surface links on the parent resource.

## Considered Options

- **(A)** Document paths in the API reference only — no runtime discoverability; clients hardcode paths; path changes require client updates
- **(B) ✓** `parentLink: true` injects `_links.<compositionId>` — discoverable from the parent resource GET response; path changes transparent to clients navigating via links

## Decision Outcome

Chosen option: B.

## More Information

From [resource-composition](../concepts/resource-composition.md).
