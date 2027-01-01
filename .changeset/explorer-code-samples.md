---
"@codeforamerica/blueprint-explorer": minor
---

Every operation in a set that uses the Explorer now has `x-codeSamples`, a curl call and a call through the generated TypeScript client, which the API reference shows and Try it fills in from its form. A call that returns Server-Sent Events gets a TypeScript sample that reads each event as it arrives. A package adds another language with a `build:core` generator that returns them as an overlay.
