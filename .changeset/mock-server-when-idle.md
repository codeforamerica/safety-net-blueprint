---
"@codeforamerica/blueprint-mock-server": minor
---

Before, a test checking what the reactions to a request did, or that one did nothing, waited a guessed time, which failed whenever the machine was busy. Now the mock `createMockServer` returns has `whenIdle()`, which settles once the reactions every request so far set off are done.
