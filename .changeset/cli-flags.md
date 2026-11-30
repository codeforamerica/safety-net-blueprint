---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-build`, `blueprint-validate --routing`, `blueprint-generate-postman-collection` and `blueprint-generate-ts-clients` cut a flag's value at its first `=`, and most commands took only `--name=value`. Now every command keeps the whole value and also takes `--name value`.
