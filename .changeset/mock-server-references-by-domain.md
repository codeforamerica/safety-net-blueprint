---
"@codeforamerica/blueprint-mock-server": patch
---

Before, when two domains each had a resource of the same name, a related record was looked for in whichever came first: an id could be refused or accepted against the other domain's records, a link could point at the other domain's route, a delete could be refused by the wrong records, and a reaction to an event about one could miss its records. Now each is found in the domain its relationship, polymorphic mapping or event type names. (#565)
