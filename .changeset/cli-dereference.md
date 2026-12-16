---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build --bundle` built the set a second time to inline its `$ref`s. Now `blueprint-dereference --spec=BUILD-OR-RELEASE --out=DIR` writes a copy of what's already built with every `$ref` inlined, and `--bundle` is removed.
