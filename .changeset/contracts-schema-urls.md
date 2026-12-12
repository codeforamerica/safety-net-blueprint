---
"@codeforamerica/blueprint-safety-net-contracts": minor
---

**Breaking:** The contracts name the framework's files at `https://blueprint.codeforamerica.org/core/`, name each contract's schema by URL in `$schema`, and no longer have `version` or `x-visibility`. Where your overlays target any of these, change them to match. (#568)
