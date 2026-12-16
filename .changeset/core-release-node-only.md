---
"@codeforamerica/blueprint-core": minor
---

Before, `@codeforamerica/blueprint-core/browser` exported `release()`. Now `release()` is only in the main entry, in Node, where it also validates the release and runs packages' `release`-phase generators; a page loads contracts that are already released.
