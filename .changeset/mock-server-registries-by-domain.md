---
"@codeforamerica/blueprint-mock-server": patch
---

Before, `/platform/registry/{type}` served every registry of a type as one list, whatever domain owned it. Now the mock serves each domain's registry at `/platform/registry/{domain}/{type}`, and its list of registries gives each one's domain, as the framework's registries API declares. (#565)
