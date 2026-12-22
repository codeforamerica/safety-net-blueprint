---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build` and `blueprint-release` wrote only the contract set. Now they also write what installed packages' generators add: contracts under `generated/PACKAGE-NAME/`, and files for people under `dist/PACKAGE-NAME/`, which a release doesn't copy from its build. (#587)
