---
"@codeforamerica/blueprint-cli": patch
---

Before, `blueprint-generate-ts-clients` finished by suggesting `import { getPerson }`, which a set without a `getPerson` operation doesn't have. Now its example names one of the first domain's own operations.
