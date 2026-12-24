---
"@codeforamerica/blueprint-rules-engine": patch
---

Before, the `Graph` type in `types.d.ts` didn't declare `formatVersion` or `constants`, which `evaluate` reads. Now it declares both, each constant a `ConstantNode`, so TypeScript checks a graph that has them.
