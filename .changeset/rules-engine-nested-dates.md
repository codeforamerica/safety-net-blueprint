---
"@codeforamerica/blueprint-rules-engine": patch
---

Before, a `format: date` input deeper in a collection item, such as `$.members[].personalInformation.dateOfBirth` or `$.months[].weeks[].start`, reached a ruleset as a string, and a field there of the wrong type wasn't reported. Now it arrives as a timestamp like a date directly on the item, so an expression needs no `timestamp()` to read it, and its type is checked. (#532)
