---
"@codeforamerica/blueprint-core": minor
---

Before, a package could add checks to validation but nothing to the build. Now a package lists `generators` in its `blueprint.yaml`, commands in any language that read the contract set as JSON and return the files they add, and `build()` validates what it builds and, when that passes, runs the `build:validate` phase's generators, returning `validation` and `files` with its result. (#587)
