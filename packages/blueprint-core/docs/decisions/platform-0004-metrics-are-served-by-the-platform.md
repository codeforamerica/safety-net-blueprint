---
description: "One generic API computing every domain's metrics, filtered and grouped by each metric's declared dimensions"
status: accepted
---

# Metrics are served by the platform

## Context and Problem Statement

Every domain can declare metrics, so where they are
read from decides whether each domain's API has to declare metric endpoints,
and what a caller can filter them by.

## Decision Drivers

- Metrics are added by any domain, as registries are; endpoints in each
  domain's API would repeat the same paths and schemas, and drift.
- A filter a metrics API names for itself — a queue, a program — is one
  domain's field, and means nothing for another domain's metrics.
- Prometheus, OpenTelemetry and Datadog label or tag a measure with the
  attributes it can be filtered and grouped by; semantic layers declare them
  with the measure as dimensions ([Metric](../administer/configuring.md#add-a-metric)).

## Considered Options

- **(A)** Each domain's API declares metric endpoints, with whatever filters its
  metrics need.
- **(B) ✓** One generic API computing every domain's metrics by domain and id.
  Each metric declares its dimensions; `q` and `groupBy` take only those.

## Decision Outcome

Chosen option: B.

## More Information

From [platform](../platform.md).
