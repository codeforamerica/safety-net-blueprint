---
"@codeforamerica/blueprint-mock-server": patch
---

Before, an event a scenario published had no `id` or `time`, and `arazzo` as its source, and a time token inside its data, such as `$now`, was sent as text. Now it's a whole CloudEvents envelope from the domain its type names, with its tokens filled in.
