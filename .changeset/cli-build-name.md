---
"@codeforamerica/blueprint-cli": patch
---

**Deprecated:** `blueprint-resolve` is now `blueprint-build`, with the same flags, and always builds, so `--resolve` is ignored. `blueprint-validate --resolved` is now `--spec`, as every other command names the contracts it reads. The old names still work, with a warning, and will be removed in a future minor version. (#473)
