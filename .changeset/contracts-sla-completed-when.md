---
"@codeforamerica/blueprint-safety-net-contracts": patch
---

Workflow's SLA types now say when a task's deadline completes, `completedWhen: object.status in ["completed", "cancelled"]`, and the state machines' states no longer carry `slaClock`, which the framework no longer reads.
