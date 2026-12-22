---
"@codeforamerica/blueprint-core": minor
---

**Breaking:** Validation now reports an event not named `{domain}.{resource}.{event}`, the last two in snake_case, and a timer's callback is named that way too: where a state machine reacted to `{domain}.{timer}`, it reacts to `{domain}.{resource}.{timer}`, as in `decision-support.suggestion.suggestion_expiry`.
