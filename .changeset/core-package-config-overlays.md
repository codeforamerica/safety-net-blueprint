---
"@codeforamerica/blueprint-core": minor
---

A set's overlay can now change a package's `blueprint.yaml` by naming it with `extends`, such as to replace one of its generators with the set's own; the build applies it as it loads, before any generator runs. An overlay that doesn't name one with `extends` never changes a `blueprint.yaml`.
