---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Where you called `resolve(docs, options)`, call `build(docs, options)`, and where you used its types `ResolveOptions` and `ResolveResult`, use `BuildOptions` and `BuildResult`. (#473)
