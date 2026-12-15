---
"@codeforamerica/blueprint-core": patch
---

Before, every contract package had to list at least one source folder and give a `url`. Now a package with no contracts, one that only adds validators or generators, lists `sources: []` and needs no `url`.
