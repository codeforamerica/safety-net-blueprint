---
"@codeforamerica/blueprint-core": minor
---

Before, routing was the mock server's, and checked only when a mock started. Now blueprint-core defines it, in `https://contracts.codeforamerica.org/core/schemas/routing-schema.yaml`, and `release(docs, { routing })` checks an environment's routing against the schema and the contracts it routes, throwing with every problem, with `match` to choose among implementations of one API and `handler` naming a module in a file. (#549)
