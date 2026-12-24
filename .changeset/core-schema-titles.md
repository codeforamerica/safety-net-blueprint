---
"@codeforamerica/blueprint-core": patch
---

Before, many of the framework's shared definitions, such as `SlaInfo` and `NewId`, had no `title`, so code generators made up names for their types. Now every one has a title, which generators and documentation use as its name.
