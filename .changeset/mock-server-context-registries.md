---
"@codeforamerica/blueprint-mock-server": minor
---

A context binding or `forEach` reading `from: platform/registry/{domain}/{type}` gets the registry's entries. Before, a `forEach` with a field-value `where:` visited only the first 25 matching records; now it visits every match. (#582)
