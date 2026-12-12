---
"@codeforamerica/blueprint-core": minor
---

Before, a contract had to be one of the framework's types. Now a package can declare its own, a JSON Schema whose URL a contract names in `$schema`, which the build checks it against as type `custom`; a schema that extends the framework's registry or config schema makes its contracts registries or configs, and one extending another framework schema is refused (`extends-unsupported`). (#568)
