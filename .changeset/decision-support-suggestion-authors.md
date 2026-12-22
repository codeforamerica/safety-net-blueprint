---
"@codeforamerica/contracts-decision-support": minor
---

**Breaking:** A suggestion now records what proposed it (`authorType`, `authorId`), an operation suggestion can have a `category`, and each category follows `https://contracts.codeforamerica.org/decision-support/schemas/suggestion-categories-schema.yaml`, which requires its `subjectType`; a suggestion about a different kind of record than its category is refused with `409`. (#582)
