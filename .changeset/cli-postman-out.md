---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** `blueprint-generate-postman-collection --out` names the folder it writes `postman-collection.json` in, made if it doesn't exist: where you gave a file name, give its folder. The collection is named for the set's package, and every request has its API's base path in front, where a path that began with the same word was left without it.
