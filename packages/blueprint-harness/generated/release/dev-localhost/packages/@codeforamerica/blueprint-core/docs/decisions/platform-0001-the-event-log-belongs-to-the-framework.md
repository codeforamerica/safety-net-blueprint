---
description: "Every set gets it; no set declares its own"
status: accepted
---

# The event log belongs to the framework

## Context and Problem Statement

Every domain's events have to be readable in one
place for a causal chain to be followed across domains, so where the log's
contract lives decides whether every set has the same one.

## Decision Drivers

- A log each set declares for itself drifts: filters, paging and streaming
  would differ from set to set, and so would every client reading them.
- Every set needs it; none has a reason to change its shape.

## Considered Options

- **(A)** Each contract set declares its own event log API.
- **(B) ✓** The framework provides it in the base contracts, and a set declaring
  the same routes is refused as a duplicate.

## Decision Outcome

Chosen option: B.

## More Information

From [platform](../concepts/platform.md).
