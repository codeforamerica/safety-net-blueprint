---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** `schemasDir` and `baseContractsDir` are no longer exported. Where you read a framework file through them, find it among what `discover` returns for any folder, which includes the framework's files and its `blueprint.yaml`, whose `url` is their URL prefix. (#568)
