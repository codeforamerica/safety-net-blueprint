---
"@codeforamerica/blueprint-mock-server": patch
---

Before, guards and steps saw only the caller's id and roles. Now they see every field the security scheme's `x-caller` reads, such as the offices a caller works for, as `$caller.offices`.
