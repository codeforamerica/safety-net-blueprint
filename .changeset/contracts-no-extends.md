---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** Before, the contracts shipped `domains/platform/platform-state-machine.yaml`, with four role guards and the timer procedures, which their state machines inherited with `extends:`. Now it's gone: the timer procedures are the framework's, and each guard checks its role with the `actors:` it already listed. A state's state machine that extended the file declares what it used itself. (#567)
