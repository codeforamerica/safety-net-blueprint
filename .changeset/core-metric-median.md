---
"@codeforamerica/blueprint-core": minor
---

A metric can now take the median of a value worked out from each record, with `aggregate: median` and a CEL `value` that gives a number or a duration in seconds, such as how long after a line ended it was published. Validation checks the fields `value` reads, as it does a filter's. (#601)
