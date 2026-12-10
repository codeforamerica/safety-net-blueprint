---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a relationship expanded to another document's schema copied it, and what it refers to, into the referring document: its relative `$ref`s then failed, and where the document had a schema of the same name, the field used that one without a word. Now the expanded field is a `$ref` to the schema in the document that declares it, by relative path, and nothing is copied. (#565)
