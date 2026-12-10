---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, an overlay action that matched no document, or several without `files`, `target-api` or `target-version` saying which, applied to nothing with a warning, so an action that had worked stopped silently once a package added a document with the same path; and `target-api` matched a document's `info.x-api-id`. Now such an action stops the build, which lists every one, and `target-api` matches `info.x-api`, the API a document declares within its domain: where a document said `x-api-id: applications`, it says `x-api: applications`. An `add` of a top-level key, such as `$.webhooks`, applies to a document without it; before, it applied to none. (#565)
