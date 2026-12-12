---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** `x-visibility` is no longer an extension, and validation warns where it remains (`x-visibility-ignored`). Remove it; who may call an API is its OpenAPI `security`. (#568)
