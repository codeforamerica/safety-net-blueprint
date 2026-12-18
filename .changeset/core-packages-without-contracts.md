---
"@codeforamerica/blueprint-core": patch
---

Before, a `blueprint.yaml` had to list at least one source folder. Now `sources: []` is allowed, for a set that only uses packages and gives them settings, or a package with no contracts, which then needs no `url`.
