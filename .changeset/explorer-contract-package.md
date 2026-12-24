---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** The Explorer is now a contract package. Where you ran its `build.js` or called its page exports, such as `buildContextMap`, with a `config.yaml`, list it as a dependency of your set and give its settings under `packages:` in `blueprint.yaml`: `blueprint-build` puts the documentation in the build, and `blueprint-portal` adds the mock, Try it, Scenarios, the Playground and each release's environment.
