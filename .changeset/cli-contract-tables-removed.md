---
"@codeforamerica/blueprint-cli": patch
---

Before, the package carried `scripts/contract-tables/`, which exported a contract set's state machines, rules, metrics and SLA types to CSV tables and imported them back. It kept one state machine per domain, and its rules table read a field rules files no longer have. Now it's removed. (#565)
