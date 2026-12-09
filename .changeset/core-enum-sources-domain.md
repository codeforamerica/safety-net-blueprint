---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, an `x-enum-source` that named no values was a warning and left the field open, one naming a machine (`{ source: states[].id, machine: Review }`) took the states of the last `Review` machine in any domain, and one whose domain had no states or SLA types of its own took another domain's. Now states and SLA types come from the annotated document's own domain, and `build` throws when an `x-enum-source` names no values, listing every one. A key named `x-enum-source` in a document that holds no schemas, such as a registry entry, is no longer read as one. (#565)
