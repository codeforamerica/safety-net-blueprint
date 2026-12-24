---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** The framework's data classifications, for a field's `x-data-classification` and an annotation's `dataClassification`, are `pii` and `phi`. Where you use others, such as `fti`, add them with an overlay that updates `$.$defs.x-data-classification.items.enum` in `https://contracts.codeforamerica.org/core/defs/extensions.yaml`.
