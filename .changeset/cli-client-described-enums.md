---
"@codeforamerica/blueprint-cli": patch
---

`blueprint-generate-ts-clients` now exports a field written as a `oneOf` of `const` as an enum, as it does a bare `enum`, with each value's description as that member's comment.
