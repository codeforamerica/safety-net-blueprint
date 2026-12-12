---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a state machine got `requestTimer` and `cancelTimer` by naming a library of them with `extends:`, which each set wrote itself. Now every state machine has them from the framework without naming anything, and `extends:` is refused (`extends-removed`): declare guards and procedures in the document, and write a role check as `actors:` on a guard. (#567)
