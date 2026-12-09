---
"@codeforamerica/blueprint-mock-server": patch
---

Before, a mock-data record seeded every API with a schema of its name, whatever its context. Now it seeds only the APIs of the context its document declares, and the mock-data check reports a record that matches no schema in that context. An API's inline examples are no longer seeded, even in a set with no mock data: they only illustrate, and may name records the set doesn't have. (#565)
