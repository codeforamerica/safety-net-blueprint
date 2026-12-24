---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Validation now reports new errors, so a set that passed before can fail: a POST that creates a record without a 201 response, a DELETE without a 204, an operationId that is not camelCase, and a composition whose `flatten` or `links` cannot work. Fix what it reports; core's `docs/concepts/validation.md` gives the fix for each rule.
