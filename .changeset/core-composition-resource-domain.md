---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** A composition finds each `resource:` in its own domain, so two domains can each have a resource of the same name. Before, a composition that named another domain's resource passed validation when the name was unique in the set; now it fails with "names no resource in domain". (#565)
