---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Before, `blueprint-resolve` changed the contracts for an environment with `--env-target` and `--env-variables`. Now `blueprint-build` is the same for every environment, and `blueprint-release --spec=<dir> --out=<dir>` releases it for one without building again, with `--env-overlay` to change how callers sign in and `--env-variables` to fill in every `${VAR}`; run the mock and generate clients from a release. (#473)
