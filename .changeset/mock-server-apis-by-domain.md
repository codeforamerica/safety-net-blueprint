---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, `startScenario` and `runScenario` took a scenario's content and found each source's document by the file name its `url` ends in, so two packages' files of one name were one; `operationIndex` keyed operations by that file name too, `intake-openapi.yaml#createApplication`; and `/health` listed API names from file names. Now the runner takes the scenario as core loaded it, `startScenario(scenario, …)` where you wrote `startScenario(scenario.content, …)`, and follows each source's `url` from the scenario's location, as Arazzo says; `operationIndex` keys an operation by its id, which is unique in the set, and a channel by its document's path and URL; and `/health` answers `{ status, domains }`. Routing names domains, an API declared within a domain, or operations, as core's routing does: the mock client keeps the sessions in a page with `except: [{ domain: 'transcription', api: 'sessions' }]`. (#565)
