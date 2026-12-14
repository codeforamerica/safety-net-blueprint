---
"@codeforamerica/blueprint-mock-server": minor
---

Before, a field a create's request schema marks `writeOnly` was stored and returned like any other. Now it's checked, then left out of the record, as OpenAPI means it. (#583)
