---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build` and `blueprint-release` wrote only the contract set. Now they also write what installed packages' generators add, each package's under `generated/PACKAGE-NAME/`: `blueprint-build` their contracts with the rest of the set and the `build:validate` phase's files when the build passes validation, and `blueprint-release` the `release` phase's files when the release passes. (#587)
