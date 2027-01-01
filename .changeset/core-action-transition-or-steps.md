---
"@codeforamerica/blueprint-core": patch
---

Before, a state machine action needed `steps`, even when moving to another state was all it did. Now it needs a `transition` or `steps`, or both.
