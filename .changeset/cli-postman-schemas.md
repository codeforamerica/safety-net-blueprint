---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-generate-postman-collection` gave a new collection a random `_postman_id`, and `blueprint-export-schemas` skipped a document whose `$ref`s it couldn't resolve. Now the ID comes from the set's npm name, so it's the same every time, and `blueprint-export-schemas` stops with an error naming the document and the `$ref`.
