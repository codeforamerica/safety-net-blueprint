---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a polymorphic reference's type named a resource in any domain, and a `discriminator.mapping` value was a resource name (`member: ApplicationMember`). Now a type names a resource in the reference's own domain, and a mapping value names a resource as an FK does, with `domain` for one in another domain: `application: { resource: Application, domain: intake }`, or `External`. Validation refuses a string mapping value, and says which domain has a resource a type names. (#565)
