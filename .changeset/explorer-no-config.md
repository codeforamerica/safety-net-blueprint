---
"@codeforamerica/blueprint-explorer": patch
---

Before, building the Explorer failed with ENOENT unless `config.yaml` and `context-map/config/config.yaml` existed. Now the domains come from the contracts, and the site is named "Blueprint" unless its `brand.name` says otherwise. (#534)
