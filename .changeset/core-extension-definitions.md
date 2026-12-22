---
"@codeforamerica/blueprint-core": minor
---

Before, each `x-` extension's shape was checked by rules of its own, such as `operation-x-relationship-missing-id` and `sortable-field-lexical`. Now each is defined in `https://contracts.codeforamerica.org/core/defs/extensions.yaml`, and every `x-` field a contract has is checked against its definition, reported as `extension-shape`. (#568)
