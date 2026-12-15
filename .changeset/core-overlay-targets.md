---
"@codeforamerica/blueprint-core": patch
---

Before, an overlay whose target path was also in a package's own overlay, such as `$.info`, stopped the build for matching two files. Now an overlay never targets another overlay.
