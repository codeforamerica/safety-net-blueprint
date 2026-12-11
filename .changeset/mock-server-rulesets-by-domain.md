---
"@codeforamerica/blueprint-mock-server": patch
---

Before, two domains' rulesets of one name were one to the mock: the last loaded answered both domains' endpoints and `evaluate:` steps, and a step naming no ruleset was skipped with a warning. Now a step evaluates its machine's own domain's ruleset, each domain's endpoint its own, and a step naming none fails. (#565)
