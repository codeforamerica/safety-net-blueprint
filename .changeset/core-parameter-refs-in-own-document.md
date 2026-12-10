---
"@codeforamerica/blueprint-core": patch
---

Before, a generated composition or ruleset endpoint could refer to a path parameter another document defined, such as `#/components/parameters/AppParam` from another domain's API, which its own document does not have. Now a composition endpoint refers only to parameters of the document it is added to, and a ruleset endpoint writes its path parameters inline. (#565)
