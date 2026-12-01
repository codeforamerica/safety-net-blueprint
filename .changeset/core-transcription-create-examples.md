---
"@codeforamerica/blueprint-core": patch
---

Before, `createTranscriptionSession` had no request example, so a contract set's Try it started a session from an empty body, which is refused. Now it and `createTranscript` have examples that are accepted: a session under the `whisper` profile, and a chat under `typed`.
