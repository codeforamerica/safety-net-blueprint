---
"@codeforamerica/blueprint-mock-server": patch
---

A sectionView's index now applies `q`, `limit` and `offset` to its sections and answers with `total`, `limit`, `offset` and `hasNext` beside them. Rules endpoints are served under the domain API's own server path, so they match the API reference when that path isn't `/{domain}`.
