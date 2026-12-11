---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** Workflow's API no longer declares `/metrics` and `/metrics/{metricId}`; its metrics are read from the platform at `/platform/metrics/workflow/{metricId}`. Its task metrics list `queueId` and `programType` as dimensions, so one queue's or one program's is `?q=programType:snap`. (#565)
