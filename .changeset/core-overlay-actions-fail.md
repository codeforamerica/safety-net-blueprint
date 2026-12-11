---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, an overlay action named the file it changed with `file`, `files`, `target-api` or `target-version`, and one matching no document, or several without them, applied to nothing with a warning. Now an overlay names the context it changes with `x-domain: intake`, or one file with the Overlay Specification's `extends`, each action applies to the one document there with its path, and an action matching none or several stops the build, listing every one; an action with `file`, `files`, `target-api` or `target-version` stops it too, saying what to write instead. An `add` of a top-level key, such as `$.webhooks`, applies to a document without it; before, it applied to none. (#565)
