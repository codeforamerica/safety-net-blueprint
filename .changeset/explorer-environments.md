---
"@codeforamerica/blueprint-explorer": minor
---

Before, the explorer built a site from contracts resolved for one environment. Now it builds from what `blueprint-build` wrote and releases it for each environment `config.yaml` lists, with its overlay, `variables` for its `${VAR}`s, routing and sign-in, and with Try it on, a menu in the page's header switches between them, each keeping its own records and sign-in. (#473)
