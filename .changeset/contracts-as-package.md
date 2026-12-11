---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** Before, a state built these contracts from the package's `src` folder, passing its `src/overlays` first. Now a state lists the package in its `package.json` and builds its own set from its `blueprint.yaml`, and the package's overlays apply without being given; `src/overlays/config.yaml` is gone, and the overlays name the framework file they change with `extends`, which needs the blueprint-core that reads it. (#565)
