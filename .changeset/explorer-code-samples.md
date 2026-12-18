---
"@codeforamerica/blueprint-explorer": minor
---

Before, a set's contracts had no code samples, and Try it wrote each operation's call as curl and TypeScript itself. Now every operation in a set that uses the explorer has `x-codeSamples` for curl and for a call through the generated TypeScript client, each value a caller fills in written as `{{$request.path.applicationId}}`, which the API reference shows and Try it fills in from its form; a package adds a language with a `build:core` generator that returns them as an overlay.
