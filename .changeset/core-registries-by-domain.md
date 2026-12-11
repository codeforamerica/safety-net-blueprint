---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a registry was named by its type alone, across the set, so two domains' `terms` registries were one list. Now a registry is the list of the domain that owns it:
- `extract(docs, 'registries')` groups by domain, then type: where you read `result.policies`, read `result.platform.policies`.
- The framework's registries API reads `/registry/{domain}/{type}` and `/registry/{domain}/{type}/{entryId}`, and its list gives each registry's `domain`.
- `x-enum-source: { registry: … }` reads the field's own domain's registry.
- Annotations cite their own domain's registries, or another domain's that the new `registryDomains` lists: `registryDomains: { platform: [policies] }`. Validation refuses a citation of another domain's registry that isn't listed, naming the domain that has it. (#565)
