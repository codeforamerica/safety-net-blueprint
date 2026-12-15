---
"@codeforamerica/blueprint-core": minor
---

Before, `build()` left compiling rules graphs to the caller, with `generate(docs, 'graph')`, and nothing validated them. Now `build()` adds each ruleset's graph to the set, beside its rules file, and validates it against `graph-schema.yaml`; `generate(docs, 'graph')` still compiles rules without building.
