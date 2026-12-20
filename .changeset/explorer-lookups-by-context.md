---
"@codeforamerica/blueprint-explorer": patch
---

Before, the Scenarios page took an action by its id alone, so a step running intake's `submit` was shown as the transcript lifecycle in another context, which has one too; and a procedure, ruleset, composition or reaction a note named came from whichever context declared it first. Now each step's action, ruleset and composition comes from what the build marked its operation as, and a note's names are looked up in the step's own context and the state machines it extends. The state machine pages likewise take a called procedure's events from the procedure the calling machine resolves. (#565)
