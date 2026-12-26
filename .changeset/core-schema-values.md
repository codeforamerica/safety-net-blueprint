---
"@codeforamerica/blueprint-core": minor
---

Before, a field's fixed values had to be a bare `enum` for validation, rules, routing, Postman collections and event examples to see them. Now a `oneOf` of `const`, each with a `description`, works the same, and `doc.model.schemas` on OpenAPI, AsyncAPI and schema documents lists every schema with fixed values by its JSON pointer, with each value's description.
