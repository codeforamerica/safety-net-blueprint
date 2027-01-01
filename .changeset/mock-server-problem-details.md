---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** The mock answers every error as Problem Details, `application/problem+json`, with `type`, `title`, `status` and `detail` in place of `message`, keeping `code` and `details`. (#603)
