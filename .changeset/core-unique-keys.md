---
"@codeforamerica/blueprint-core": minor
---

Before, a contract couldn't say which fields identify a resource's records. Now `x-unique-keys` on a component schema lists them, each key with an optional CEL `where`, as a partial unique index does, and a record repeating an existing one by a key is refused with `409`. (#566)
