---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Where a contract had `$schema: state-machine-schema.yaml` and `version: "1.0"`, name its schema by URL, `$schema: https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml`, and remove `version`. The build gives the URL for a file name, and refuses `version` (`version-removed`). (#568)
