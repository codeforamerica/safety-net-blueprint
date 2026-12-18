---
"@codeforamerica/blueprint-explorer": minor
---

Before, the explorer built a site from a folder and a `config.yaml`, with `buildSite`, its page exports or `build.js`. Now it's a contract package: a set lists it as a devDependency and gives its settings under `packages:` in `blueprint.yaml`, its generator puts the documentation in the build, and `blueprint-portal --build --release ... --out` adds the mock, Try it, Scenarios, the playground and each release's environment, with each environment's `portal.yaml` (`mock`, `oauth`); `buildSite`, the page exports, `build.js` and `config.yaml` are removed.
