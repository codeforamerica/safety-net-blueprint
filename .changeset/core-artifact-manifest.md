---
"@codeforamerica/blueprint-core": patch
---

Before, `generate(docs, 'artifact')` without a `manifest` option left out the set's `events.source`, so a mock booted from it named events without it. Now it makes the same manifest `build()` does, from the set's `blueprint.yaml`.
