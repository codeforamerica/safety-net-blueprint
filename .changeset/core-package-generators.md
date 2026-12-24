---
"@codeforamerica/blueprint-core": minor
---

Before, a package could add checks to validation but nothing to the build. Now a package lists `generators` in its `blueprint.yaml`, commands in any language that `build()` and `release()` run at a named phase, each package's after those of the packages it uses and the set's last: contracts and overlays from `build:load`, `build:overlay` and `build:core` join the set under `generated/PACKAGE-NAME/`, and files for people from `build:validate` and `release` go under `dist/PACKAGE-NAME/`, which the build's manifest names so nothing reads it as contracts. (#587)
