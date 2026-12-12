---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build --spec` took a folder of contracts, and a package's own overlays were passed with `--overlay` before yours. Now `--spec` also takes a set's `blueprint.yaml`, and the build brings in the contract packages its `package.json` depends on and applies their overlays itself, writing each package's files, its `blueprint.yaml` among them, under `packages/` and a `.blueprint/manifest.yaml` that `blueprint-release` and `blueprint-bundle-contracts` carry along. (#565)
