---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a finding's `path` from `validate` could be a pointer alone (`/machines/0/states/0`), a name of the check's own (`metrics[m].dimensions`, `/applications/{applicationId}`) or the document's relative path. Now every finding's `path` is the document's path, then `#` and a JSON Pointer into it, as a package's validator writes one, `…/workflow-metrics.yaml#/metrics/0/dimensions/1`, and the report shows the pointer after each rule: `error   unknown-metric-dimension (at /metrics/0/dimensions/1): …`. (#581)
