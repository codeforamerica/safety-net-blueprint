---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, an overlay's `replace` or `add` given as a `$ref` was never read, and an `add` of a key already there was skipped, both without a word. Now `load` reads the `$ref` relative to the overlay's file, stopping when it can't, and an `add` of a key already there, or any action that can't be applied, stops the build, saying what's wrong. (#565)
