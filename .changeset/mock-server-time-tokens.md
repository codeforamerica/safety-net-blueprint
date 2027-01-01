---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** The short time tokens `$now+7d`, `$now-8h`, `$now+30m` and `$now+1w` are removed, and one in mock data, a stub or a step is an error. Write the ISO 8601 duration: `$now+P7D`, `$now-PT8H`, `$now+PT30M`, `$now+P1W`.
