---
description: "New duration measurements can be defined without schema changes"
status: accepted
---

# Duration metrics via event pairs

## Context and Problem Statement

Whether duration metrics are pre-computed task fields or defined declaratively as event-pair correlations.

## Decision Drivers

- Pre-computing duration as a task field requires deciding in advance which event pairs define a measurement. Adding a new measurement requires a schema change.
- The declarative model — `from` event, `to` event, correlated by a `pairBy` field — lets authors define new measurements without schema changes.

## Considered Options

- **(A)** Duration stored as pre-computed task fields
- **(B) ✓** Duration metrics defined via `from`/`to` event pairs correlated by a `pairBy` field

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
