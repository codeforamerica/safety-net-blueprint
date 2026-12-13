---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** A set listing the `suggestions` capability gives `authorType` its values by overlay, mapping each to a resource or `External`, as it does `subjectType`; without them the build fails (`polymorphic-type-not-enum`). A suggestion now records what proposed it (`authorType`, `authorId`), an operation suggestion can have a `category`, and each category follows `https://blueprint.codeforamerica.org/core/schemas/suggestion-categories-schema.yaml`, which requires its `subjectType`; a suggestion about a different kind of record than its category is refused with `409`. (#582)
