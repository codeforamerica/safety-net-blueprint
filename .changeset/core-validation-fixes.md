---
"@codeforamerica/blueprint-core": patch
---

Before, a composition section named with dashes, such as `health-coverage`, gave its generated operations operationIds with dashes in them, and `missing-domain` asked some kinds of document for a top-level `domain` they don't take. Now the section's name is camelCased in the operationId (`HealthCoverage`), and the message names `info.x-domain` or `domain`, whichever the document takes.
