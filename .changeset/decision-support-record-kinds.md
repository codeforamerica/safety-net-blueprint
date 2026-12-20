---
"@codeforamerica/contracts-decision-support": minor
---

**Breaking:** Where your set listed the `suggestions` capability and gave `subjectType`, `authorType` and `sourceType` their values by overlay, depend on this package and add entries to its `suggestion-subjects`, `suggestion-authors` and `suggestion-evidence-sources` registries instead, each naming a resource or `external: true`; the build fails until `suggestion-subjects` has one. Categories are added to `suggestion-categories` the same way. A suggestion no longer has `fingerprint`: a repeat is refused by its `x-unique-keys`, and evidence naming no change in its patch is refused with `409`, not `422`. (#566)
