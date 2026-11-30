---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, `resolve` changed the contracts for an environment through `${VAR}`s and `x-environments` markers (`envTarget`, `envVariables`, and `unresolved` in its result), and required sign-in on every domain API. Now `build` (formerly `resolve`) is the build, the same for every environment, leaving `${VAR}`s as written and requiring no sign-in, and `release(docs, { overlays, envFile, env })`, also on `/browser`, releases it: an overlay that may change only how callers sign in, then a value for every `${VAR}` from the env file's text, with `env` overriding the names it declares, then sign-in on every domain API. It throws when a `${VAR}` has no value. Validation warns where `x-environments` remains. (#473)
