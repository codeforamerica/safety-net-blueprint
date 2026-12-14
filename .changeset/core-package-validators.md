---
"@codeforamerica/blueprint-core": minor
---

Before, checking a package's own contract type in a way its schema couldn't, such as one contract against another, took code outside validation. Now a package lists `validators` in its `blueprint.yaml`, commands in any language that `validate` runs on the whole set, each reading it as JSON on stdin and writing its findings as JSON on stdout, as `https://blueprint.codeforamerica.org/core/defs/validators.yaml` defines; findings show as `PACKAGE/RULE`, and `extract(input, 'docs')` gives a JavaScript validator real Docs. (#581)
