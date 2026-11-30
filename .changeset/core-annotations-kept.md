---
"@codeforamerica/blueprint-core": patch
---

Before, built contracts lost `x-enum-source` once the build had used it. Now the build keeps every annotation an author wrote beside what it fills in from it, so a reader can still tell where an `enum` came from.
