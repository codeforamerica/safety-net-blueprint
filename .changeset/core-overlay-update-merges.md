---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** An overlay's `update:` merges as the Overlay Specification says: an object merges into the one there at every level, and a list is added to the end of the list there. Where an `update:` swapped a list, such as an enum's values, use `replace:`.
