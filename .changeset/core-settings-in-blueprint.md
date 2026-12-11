---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a set's settings were a `config:` block in an overlay (`x-event-type-prefix`, `x-relationship`, `x-capabilities`, `x-casing`, `x-pagination`, `x-search`), and `x-casing: snake_case`, cursor pagination and filtered search were accepted and changed nothing. Now they're in the set's `blueprint.yaml` (`events: { typePrefix }`, `relationships: { style }`, `capabilities`, `casing`, `pagination: { style }`, `search: { style }`) and `build(docs, { settings })` takes them; an overlay with `config:` stops the build, giving the lines to move, and a value not implemented yet stops it, naming the one that works (#571). (#565)
