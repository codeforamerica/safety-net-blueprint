---
"@codeforamerica/blueprint-core": patch
---

Before, `validate` didn't check OpenAPI documents against the OpenAPI specification, so one with, say, `paths` as a list, or a response with no `description`, passed. Now every OpenAPI document is checked against the OpenAPI Initiative's JSON Schema for OpenAPI 3.1, and what doesn't conform is reported as `schema-conformance`, as for every other contract. (#581)
