---
"@codeforamerica/blueprint-core": patch
---

Before, the endpoints the build generates for a composition's state (`/{section}` and the item paths) had 200 responses with no `description`, which OpenAPI requires. Now each has one, such as "The ReviewProgress record, updated." or "A page of ReviewProgress records.", and a section panel's and a composition's own 200 read in the same words, such as "The applicationReview composition." in place of "applicationReview retrieved successfully." (#581)
