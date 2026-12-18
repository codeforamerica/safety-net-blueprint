---
"@codeforamerica/blueprint-core": minor
---

Before, checking a package's own contract type in a way its schema couldn't, such as one contract against another, took code outside validation. Now a package lists `validators` in its `blueprint.yaml`, commands in any language that `validate` runs on the whole set, each reading it as JSON on stdin and writing its findings as JSON on stdout, as `https://blueprint.codeforamerica.org/core/defs/validators.yaml` defines; each document comes as the same plain data core reads, with everything `extract` reads out of the set as `extracts`; findings show as `PACKAGE/RULE`. (#581)
