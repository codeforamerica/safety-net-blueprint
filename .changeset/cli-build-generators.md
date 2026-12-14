---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build` wrote only the contract set. Now it also writes what installed packages' generators add, each package's files under `generated/PACKAGE-NAME/`, when the build passes validation. (#587)
