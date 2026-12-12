---
"@codeforamerica/blueprint-core": minor
---

Before, a contract set was one folder, and `discover(dir)` found only its files. Now a set can use contract packages, npm packages whose `blueprint.yaml` gives their `sources` and `url`: `discover('path/to/blueprint.yaml')` returns the set's files, the framework's, those of each package its `package.json` depends on, and each package's `blueprint.yaml` (type `package`), each file with its package's npm name (`package`) and the `url` a `$ref` names it by, the `$id` it declares or else its package's `url` and its path; `discover(dir)` returns the framework's files with the folder's. `build` applies each package's own overlays before the set's, and returns a `manifest`, listing each package's folder and URL prefix and the set's `events.source`, which `generate(docs, 'artifact', { manifest })` carries into the artifact. (#565)
