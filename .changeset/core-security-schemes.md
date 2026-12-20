---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, no domain API stated how callers sign in. Now resolve makes every domain API require the shared schemes in `https://contracts.codeforamerica.org/core/components/security-schemes.yaml`, whose default is `callerId` (the `X-Caller-Id` header) in place of `bearerAuth`. A state overlays it with its real sign-in, `x-caller` on a scheme names the claims that identify the caller, an operation that names `callerId` gets the environment's schemes, such as an adapter's credential request, and validation reports a hand-written top-level `security` in a domain API as an error. (#473)
