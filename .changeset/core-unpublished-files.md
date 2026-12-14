---
"@codeforamerica/blueprint-core": minor
---

Before, a package whose `package.json` `files` left out its `blueprint.yaml`, a source folder or a file its validator runs validated cleanly and published without it. Now `validate` fails with `unpublished-file`, on the package's `blueprint.yaml`, naming what to add, reading `files` as npm does, patterns and `!` included. (#581)
