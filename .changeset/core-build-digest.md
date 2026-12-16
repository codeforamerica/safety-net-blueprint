---
"@codeforamerica/blueprint-core": minor
---

Before, nothing in a build said which contracts it held. Now `build()`'s manifest has `build`, a SHA-256 of its contracts, which a release keeps, so a tool given several releases can tell they came from the same build.
