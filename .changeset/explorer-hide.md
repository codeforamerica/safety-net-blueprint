---
"@codeforamerica/blueprint-explorer": minor
---

A site can now leave out sections it doesn't need with `hide` in `config.yaml`, such as `hide: [context-map]` for a developer portal. A hidden section isn't built, the home page has no card for it, and links to it from other sections show as plain text, or are left out when they only point there.
