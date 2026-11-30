---
"@codeforamerica/blueprint-explorer": minor
---

Build a site from the build, the contracts `blueprint-build` wrote: the explorer releases it, as `blueprint-release` does. `environments` in `config.yaml` lists each one's overlay, values for its `${VAR}`s (`variables`), routing and sign-in, and with Try it on, a menu in the page's header switches between them, each keeping its own records and sign-in; the reference pages show the first one's release. Where the environment's contracts say how to sign in (OAuth 2.0 or OpenID Connect), the header has Sign in, and a call that requires it asks first, as Swagger UI's Authorize does; `sign_in` in `config.yaml` names the client. A call sent to a real server carries only the headers its API's contract declares, with its security schemes'. (#473)
