---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** Before, `blueprint-generate-ts-clients` wrote one client per OpenAPI file, named for it (`intakeRules.evaluateInterviewFlags`, from `./generated/intake-rules`), and `blueprint-build --api` kept one file's API. Now the generator writes one client per domain, flat, with the operations and events of all of its APIs, its own and any declared within it, (`intake.evaluateInterviewFlags`, from `./generated/intake`), and refuses a domain whose files declare one path, or one component differently, twice; and `blueprint-build` refuses `--api`: choose with `--domain` or `--capability`. (#565)
