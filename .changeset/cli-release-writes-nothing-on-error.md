---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-release` wrote the release and then exited with an error when validation found anything but a schema-conformance error. Now any validation error stops it before anything is written. (#565)
