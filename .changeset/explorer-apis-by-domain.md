---
"@codeforamerica/blueprint-explorer": minor
---

**Breaking:** Before, the API reference had a page per OpenAPI file, `api-reference/intake.html` and `api-reference/intake-rules.html`, and an adapter had a page of its own. Now a domain has one page, `api-reference/intake.html`, with every operation of its documents, its own API's and any declared within it, its adapter's among them, each sent from the document that declares it. The other pages are gone: a bookmark to `intake-rules.html` finds nothing, and the explorer's own links go to the domain's page. (#565)
