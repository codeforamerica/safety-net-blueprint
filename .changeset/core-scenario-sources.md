---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a scenario's `sourceDescriptions` entry naming a URL no file has was taken to be outside the set and not checked. Now it's an `unknown-source` error, as is a path naming no document; only the mock's own routes, `https://blueprint.codeforamerica.org/mock/mock-openapi.yaml`, name no document in the set. (#565)
