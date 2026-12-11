---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Where an overlay's `config:` block made your set's settings, put them in its `blueprint.yaml` and build with `blueprint-build --spec=blueprint.yaml`; `blueprint-build` prints the lines to move. Given a folder whose `blueprint.yaml` makes settings, it stops and says to build from the `blueprint.yaml`. (#565)
