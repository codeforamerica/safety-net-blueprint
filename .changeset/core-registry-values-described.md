---
"@codeforamerica/blueprint-core": minor
---

Before, a field whose values come from a registry (`x-enum-source: { registry }`) was built as a bare `enum`. Now, when the registry's entries have a `title` or `description`, it's built as a `oneOf` of each value's `const` with its title and description, so OpenAPI tools show what each value means. A field in a schema of no domain takes the platform's registry. (#603)
