---
"@codeforamerica/blueprint-core": minor
---

Before, a package could add checks to validation but nothing to the build. Now a package lists `generators` in its `blueprint.yaml`, commands in any language that return contracts, overlays or files at a phase of the build (`build:load`, `build:overlay`, `build:core`, `build:validate`), and `build()` runs them and validates the set, returning `validation` and `files` with its result, each package's under `generated/PACKAGE-NAME/` or the folder the set's `outputs.generators` names. (#587)
