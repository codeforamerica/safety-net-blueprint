---
"@codeforamerica/blueprint-cli": minor
---

Before, `blueprint-build-explorer` built a site from a build and a `config.yaml`. Now it's removed: a set that lists the explorer gets its documentation in its build, and `blueprint-portal`, in the explorer package, makes the portal from the build and its releases.
