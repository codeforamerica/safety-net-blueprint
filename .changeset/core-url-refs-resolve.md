---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, validation skipped a `$ref` to an `https://` URL, so one naming a file the set doesn't have built without a word. Now it's an `unresolved-external-ref` error unless the URL is a framework file's, a contract package's, or the `$id` of a schema in the set or shipped with core. (#565)
