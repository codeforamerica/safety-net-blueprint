---
"@codeforamerica/blueprint-mock-server": patch
---

Before, `POST /mock/reseed` emptied every collection unless the mock was started with `--seed`, and `--seed` and `--detach` did not work with a `contracts.json`. Now reseed reloads what startup loaded, config entries included, and both flags work with a `contracts.json`.
