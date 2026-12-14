---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-generate-ts-clients` wrote a temporary `*-events-types.tmp.yaml` beside each events document in the `--spec` folder while it ran, so it failed on a folder it couldn't write to and could leave the file behind. Now it writes nothing into the `--spec` folder. (#581)
