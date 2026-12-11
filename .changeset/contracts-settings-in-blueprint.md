---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** `src/overlays/config.yaml` is gone: the contracts' settings are in their `blueprint.yaml`, and their overlays name the framework file they change with `extends`, which needs the blueprint-core that reads it. (#565)
