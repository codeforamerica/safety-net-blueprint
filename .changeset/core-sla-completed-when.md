---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** A state machine's states no longer take `slaClock`, which nothing reads. Where a state said `slaClock: stopped`, give the SLA types that apply a `completedWhen`, such as `object.status in ["resolved", "closed"]`: an SLA type without one never completes.
