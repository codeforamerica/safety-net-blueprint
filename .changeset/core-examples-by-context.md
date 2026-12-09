---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** `extract(docs, 'examples')` now groups records by context, then by schema: where you read `result.Application`, read `result.intake.Application`. An API's records come only from the mock-data documents of its own context, so two contexts can each have a schema of the same name. Each record's new `source` says whether it's mock data or one of the API's inline examples, and Postman collections request only mock data. (#565)
