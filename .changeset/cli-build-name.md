---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Where you ran `blueprint-resolve`, run `blueprint-build`, which takes the same flags but `--resolve`, since it always builds. Where you ran `blueprint-validate --resolved`, pass `--spec`, as every other command names the contracts it reads. (#473)
