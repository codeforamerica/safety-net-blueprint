---
"@codeforamerica/blueprint-core": minor
---

Before, a package could add checks to validation but nothing to the build. Now a package lists `generators` in its `blueprint.yaml`, commands in any language that return contracts, overlays or files at a phase of the build or release (`build:load`, `build:overlay`, `build:core`, `build:validate`, `release`); `build()` and Node's `release()` run them and validate what they make, returning `validation` and `files`, each package's under `generated/PACKAGE-NAME/` or the folder the set's `outputs.generators` names. (#587)
