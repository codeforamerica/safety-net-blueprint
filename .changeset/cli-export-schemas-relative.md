---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-export-schemas` given a relative `--spec` could fail to follow a document's `$ref`s, depending on the folder it ran in. Now it reads a relative path as the other commands do.
