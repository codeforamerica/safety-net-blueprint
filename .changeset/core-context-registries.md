---
"@codeforamerica/blueprint-core": minor
---

Before, a state machine's context could read only records the set stores. Now `from: platform/registry/{domain}/{type}` reads a registry's entries, each with its id, and validation refuses a registry the set doesn't have (`unknown-registry`). (#582)
