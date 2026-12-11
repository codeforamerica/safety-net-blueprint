---
"@codeforamerica/blueprint-mock-server": patch
---

Before, the created, updated and deleted events the mock sent for a record left out the set's event type prefix, so with one set they didn't match the types the built contracts declare. Now they carry it, read from the build's manifest. A mock serving two builds with different prefixes refuses to start. (#464)
