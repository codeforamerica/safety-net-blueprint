---
description: "On-demand computation is simpler for the baseline; states add pre-aggregation in adapters"
status: accepted
---

# Pre-aggregation is an adapter-layer concern

## Context and Problem Statement

Whether metrics are pre-aggregated on a schedule or computed on demand.

## Decision Drivers

- ServiceNow and JSM pre-aggregate metrics on a schedule for performance. For the baseline — a development mock and contract definition — on-demand computation is simpler and always current.
- States building production implementations add pre-aggregation in their adapters; the metric definitions remain the same.

## Considered Options

- **(A)** Pre-aggregate metrics on a schedule in the baseline
- **(B) ✓** On-demand computation from live data for the baseline; pre-aggregation is an adapter-layer optimization

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
