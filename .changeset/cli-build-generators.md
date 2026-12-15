---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build` wrote only the contract set. Now it also writes what installed packages' generators add, each package's under `generated/PACKAGE-NAME/`: their contracts with the rest of the set, and their files, those of the `build:validate` phase only when the build passes validation. (#587)
