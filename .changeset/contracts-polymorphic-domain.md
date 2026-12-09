---
"@codeforamerica/blueprint-safety-net-contracts": patch
---

Each polymorphic reference writes its `discriminator.mapping` values as `{ resource, domain }`, naming the domain of a type whose resource is in another one: a document link's and a task's subject (`application: { resource: Application, domain: intake }`), and an external service call's `member` and `income`. (#565)
