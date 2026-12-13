---
"@codeforamerica/blueprint-core": minor
---

Before, checking a package's own contract type in a way its schema couldn't, such as one contract against another, took code outside validation. Now a package lists `validators` in its `blueprint.yaml`, JavaScript modules that `validate` runs on the whole set, showing each finding as `PACKAGE/RULE`; what a validator takes and returns is defined in `https://blueprint.codeforamerica.org/core/defs/validators.yaml`. (#581)
