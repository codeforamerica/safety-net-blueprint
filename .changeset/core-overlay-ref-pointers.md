---
"@codeforamerica/blueprint-core": patch
---

Before, an overlay's `replace` or `add` could `$ref` only a top-level key in another file, so `./defs.yaml#/$defs/Expenses` stopped the build. Now the part after `#` is a JSON Pointer, as in any `$ref`.
