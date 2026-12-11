---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, `resolve` changed the contracts for an environment through `${VAR}`s and `x-environments` (`envTarget`, `envVariables` and `unresolved` in its result) and required sign-in on every domain API. Now `build` leaves `${VAR}`s as written and requires no sign-in, `validate` warns where `x-environments` remains, and `release(docs, { overlays, envFile, env })`, also on `/browser`, releases the build for one environment: an overlay that changes only sign-in, throwing when an action of it doesn't apply, a value for every `${VAR}` from the env file, throwing when one has none, then sign-in on every domain API. (#473)
