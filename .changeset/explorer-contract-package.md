---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** The Explorer is now a contract package. Where you ran its `build.js` or called its page exports, such as `buildContextMap`, with a `config.yaml`, list it as a dependency of your set and give its settings under `packages:` in `blueprint.yaml`: `blueprint-build` puts the documentation in the build, and `blueprint-portal` adds the mock, Try it, Scenarios, the Playground and each release's environment. Its settings are `brand` (`name`, `logo`, `colors`, `organization`), `home`, `pages`, `script`, `annotations`, and a required `menu`, top to bottom: the site's own pages by name, groups of them, and what the Explorer builds, `autogenerate: home`, `domains` and `docs`, the last two with `hide` paths for what to leave out, such as `platform/resources/metrics` or `*/rules`.
