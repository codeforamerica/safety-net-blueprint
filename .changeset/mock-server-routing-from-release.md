---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** `blueprint-mock` no longer takes `--routing`. It uses the routing the release carries, `config/routing.yaml`, which `blueprint-release` checks against the contracts; give an environment's routing when you release it.
