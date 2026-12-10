---
"@codeforamerica/blueprint-cli": minor
---

**Breaking:** A domain's TypeScript client no longer exports a type for another domain's schema that one of its relationships expands to, such as intake's `Document`; the expanded field keeps the same type. Import that type from the other domain's client. (#565)
