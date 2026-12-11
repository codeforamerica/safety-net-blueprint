---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Before, a set's event type prefix (an overlay's `x-event-type-prefix`) was put in front of every event type in the build, and anything naming a type as text, such as a metric's filter, a scenario's condition or a stub, no longer matched. Now event types are never prefixed, and a set says which deployment its events are from with `events.source` in its `blueprint.yaml` (`https://dss.ca.gov/`), which the build records in its manifest as each event's CloudEvents `source`; an overlay's `config:` with `x-event-type-prefix` stops the build, saying to use it. (#565)
