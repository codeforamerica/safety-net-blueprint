---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Where you ran `blueprint-scaffold-api` or `blueprint-add-api-resource`, run `blueprint-scaffold domain` or `blueprint-scaffold resource`. `blueprint-scaffold project` starts a project with its `blueprint.yaml`, `package.json`, `contracts/` and `docs/` folders; `domain` also writes a starter doc and a scenario, and `--states` or `blueprint-scaffold state-machine` gives a resource a state machine. (#581)
