---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** Before, `eligibility.decision.completed` declared `path` as `automatic` or `caseworker`, though its events carried `auto` or `manual`, as a Decision's `path` does. Now it declares `auto` or `manual`; compare an event's `path` to those.
