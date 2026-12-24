---
"@codeforamerica/blueprint-explorer": patch
---

Before, building the Explorer failed with ENOENT unless `config.yaml` and `context-map/config/config.yaml` existed. Now every setting is optional: the domains come from the contracts, and the site is named "Blueprint" unless its `name` says otherwise. (#534)
