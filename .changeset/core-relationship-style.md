---
"@codeforamerica/blueprint-core": patch
---

Before, the set's `relationships.style`, such as `expand`, was written into a schema that request bodies also use, so a create body required the whole related record. Now it's written into the read schemas only, and create and update bodies keep plain ids.
