---
description: "Whether to emit one event per application (all members resolved together) or one event per member as each resolves."
status: accepted
---

# One `person.match_resolved` event per member

## Context and Problem Statement

Whether to emit one event per application (all members resolved together) or one event per member as each resolves.

## Decision Outcome

One event per member. Matching each member may take different amounts of time (especially when manual review is required for one member but not others). Emitting per-member allows Intake to record results incrementally rather than blocking the entire application on the slowest member. When `review_required` is returned, a follow-up `person.match_resolved` is emitted after manual resolution.

## More Information

From [client-management-architecture](../client-management-architecture.md).
