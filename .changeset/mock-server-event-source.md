---
"@codeforamerica/blueprint-mock-server": minor
---

**Breaking:** Before, the events the mock sent had a `source` of their context alone (`/intake`), and its own created, updated and deleted events left out a set's event type prefix that every other event carried. Now no event type is prefixed, and every event the mock sends for the system has the set's `events.source` in front of its context (`https://dss.ca.gov/intake`), read from the build's manifest; a mock serving two builds with different sources refuses to start. `EVENT_PREFIX` from `/test-utils` is deprecated: it's always empty, and will be removed. (#464)
