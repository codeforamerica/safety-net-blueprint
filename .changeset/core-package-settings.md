---
"@codeforamerica/blueprint-core": minor
---

Before, a set had no way to give settings to the packages it uses. Now its `blueprint.yaml` has a `packages:` section, one entry per package's npm name, checked against the JSON Schema the package writes in its own `blueprint.yaml` as `settingsSchema`, and each generator gets its package's entry as `settings`. (#587)
