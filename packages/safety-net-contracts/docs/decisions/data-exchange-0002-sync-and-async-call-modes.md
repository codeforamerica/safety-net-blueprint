---
description: "Call mode is per-call; the domain handles both"
status: accepted
---

# Sync and async call modes

## Context and Problem Statement

Whether to support synchronous calls (blocking, result returned inline), asynchronous calls (event-driven, calling domain waits in a state), or both.

## Decision Drivers

- Real-time identity verification during intake submission needs a result before the application can proceed — sync.
- Income verification via IEVS is batch-oriented and may take hours — async.
- Cúram and ServiceNow both support synchronous and asynchronous integration modes.
- Restricting to async-only would require real-time hub queries (MAGI Medicaid eligibility, duplicate enrollment checks) to enter a waiting state for queries that typically respond in milliseconds.

## Considered Options

- **(A)** Async only — all calls go through the event-driven waiting state pattern
- **(B)** Sync only — all calls block within the transition
- **(C) ✓** Both — `callMode` is specified per call; the domain handles both paths

## More Information

**Customization:** States can set a different default `callMode` for a given ExternalService entry via overlay on `data-exchange-config.yaml`.

From [data-exchange-architecture](../data-exchange-architecture.md).
