---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Where a `$ref` named a framework file at `https://blueprint.codeforamerica.org/base/`, name it at `https://contracts.codeforamerica.org/core/`, with the shared definitions in `defs/` (`.../core/defs/enums.yaml#/$defs/RoleType`) and every definition in them under `$defs`, as in `.../core/defs/events.yaml#/$defs/ResourceUpdatedEvent`. The build gives the new URL for each old one. (#568)
