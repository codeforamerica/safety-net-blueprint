---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, a deadline also completed when its resource entered a state marked `slaClock: stopped`. Now only its SLA type's `completedWhen` completes it, and an SLA type without one never completes: add `completedWhen`, such as `object.status in ["resolved", "closed"]`.
