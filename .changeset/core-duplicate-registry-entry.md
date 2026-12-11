---
"@codeforamerica/blueprint-core": patch
---

Before, a registry entry id that two files of one domain's registry both defined passed validation, and failed only when `extract(docs, 'registries')` read it, as the mock does at start. Now validation reports it as a `duplicate-registry-entry` error naming both files. (#565)
