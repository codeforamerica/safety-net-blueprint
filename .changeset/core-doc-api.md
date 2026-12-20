---
"@codeforamerica/blueprint-core": patch
---

Before, a tool that needed an API's name, or had to tell an events AsyncAPI document from a WebSocket API's, worked it out from the file name or the servers. Now every document that `load` and `extract(docs, 'docs')` return has `api`, the API it declares within its domain with `info.x-api`, or null for the domain's own, and `protocols`, such as `['http']`, `['ws']`, or `[]` for an events document, which the event bus carries.
