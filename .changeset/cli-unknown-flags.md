---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Before, `blueprint-generate-ts-clients`, `blueprint-export-schemas` and `blueprint-build-explorer` ignored a flag they don't take. Now they stop with `Unknown option '--name'`, as every other command does; remove any flag they report.
