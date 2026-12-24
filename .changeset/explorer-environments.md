---
"@codeforamerica/blueprint-explorer": minor
---

Before, the Explorer built a site from contracts resolved for one environment. Now `blueprint-portal` makes a portal from a build and each of its releases, which a menu in the top bar of every page switches between, each sending calls where its release's routing says, with the handler modules it names bundled into the page; esbuild is now a dependency. (#473, #549)
