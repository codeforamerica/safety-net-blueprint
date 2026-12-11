---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, the mock served metrics at `/workflow/metrics` and `/workflow/metrics/{metricId}`, filtered by `queueId` and `program`, whatever the set's APIs declared. Now it serves the framework's `/platform/metrics` and `/platform/metrics/{domain}/{metricId}`, where `q` and `groupBy` take only the fields a metric lists in `dimensions` and any other is refused with 400: where you called `/workflow/metrics/tasks_in_queue?queueId=…&program=snap`, call `/platform/metrics/workflow/tasks_in_queue?q=queueId:… programType:snap`. (#565)
