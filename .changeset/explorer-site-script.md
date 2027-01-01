---
"@codeforamerica/blueprint-explorer": minor
---

Before, every call from a built Explorer went to the mock in the page. Now the `script` setting names a JavaScript file every page loads before the mock starts, which can set `BlueprintExplorer.routing` to send chosen APIs to real services, and an operation whose call leaves the page is tagged "Real service" beside Send. (#543)
