---
"@codeforamerica/blueprint-core": minor
---

Before, a set that wanted its metrics served declared metrics endpoints in one of its own APIs. Now every set gets the framework's metrics API, `GET /platform/metrics` and `GET /platform/metrics/{domain}/{metricId}`, and a metric can list `dimensions`, the fields its `q` and `groupBy` accept: `dimensions: [queueId, programType]`. Validation reports a dimension that isn't a field of every collection the metric counts. (#565)
