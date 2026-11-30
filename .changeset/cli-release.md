---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Before, `blueprint-resolve` changed the contracts for an environment with `--env-target` and `--env-variables`. Now `blueprint-build` is the build, the same for every environment, and `blueprint-release --spec=<dir> --out=<dir>` releases it for one without building again: `--env-overlay` changes how callers sign in, `--env-variables` fills in every `${VAR}`, and every domain API requires the release's sign-in. Run the mock and generate clients from a release. (#473)
