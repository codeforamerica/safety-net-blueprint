---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Where you filter validation results by `list-endpoint-response-hasNext` or `sortable-tieBreaker-unknown`, use `list-endpoint-response-has-next` or `sortable-tie-breaker-unknown`. Before, those checks and the others meant as warnings, such as `sortable-sensitive-field` and `fk-x-relationship-missing-domain`, were reported as errors; now they're warnings.
