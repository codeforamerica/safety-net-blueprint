---
"@codeforamerica/blueprint-mock-server": patch
---

Before, routing a state machine action by the operationId its API declares, such as `completeDetermination`, stopped the mock from starting with "matches no route the mock serves". Now an action's route carries that operationId, so routing can name it.
