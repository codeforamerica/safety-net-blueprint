---
"@codeforamerica/blueprint-mock-server": patch
---

Before, a domain with two SLA types files, such as a package's and a system's own, got only the first file's SLA types, so a task naming one from the second got no clock. Now the mock reads every SLA types file of the domain. (#565)
