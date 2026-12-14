---
"@codeforamerica/blueprint-cli": patch
---

Before, a generated client left out the runtime list of a named enum its API reached through a relative `$ref` from inside a package's folder, such as `RoleType` in the framework's `defs/enums.yaml`, so only its type was there. Now `blueprint-generate-ts-clients` exports it as it does every other named enum. (#581)
