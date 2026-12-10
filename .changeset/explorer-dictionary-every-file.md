---
"@codeforamerica/blueprint-explorer": patch
---

Before, a domain's data dictionary resolved its annotations against one of the domain's OpenAPI documents, whichever was read last, so annotations on schemas in its other documents were left off — the harness's intake page showed 10 annotated fields where it has 16 — and it showed that document's version. Now annotations are resolved against every document of the domain, and the version is its own API's main document's, as on its API reference page. (#565)
