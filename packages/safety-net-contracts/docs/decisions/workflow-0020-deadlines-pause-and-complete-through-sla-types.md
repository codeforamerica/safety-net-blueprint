---
description: "Each SLA type says when its deadline pauses and completes; states carry no clock setting"
status: accepted
---

# Deadlines pause and complete through SLA types

## Context and Problem Statement

Where a deadline's pausing and completion are declared: on each state of the
state machine, as a clock setting of running, paused or stopped, or on each SLA
type, as conditions over the task. Both existed. Pausing already came from each
SLA type's `pauseWhen` ([Decision 14](workflow-0014-pausewhen-resumewhen-per-sla-type.md)),
and a state's setting decided only one thing: that an SLA type with no
`completedWhen` completed when the task entered a stopped state.

## Decision Drivers

- Two places for one fact can disagree, and nothing checked that they agreed.
- Different deadlines on one task can pause and complete for different
  reasons ([Decision 14](workflow-0014-pausewhen-resumewhen-per-sla-type.md));
  one setting per state can't say that.
- State machines describe systems with no deadlines at all. A clock setting
  required on every state made each of them answer a question about deadlines.
- Waiting must still pause the deadline rather than restart it, as federal SNAP
  regulations treat client-caused delays as excluded time (7 CFR § 273.2(f)).
  `pauseWhen` keeps the time already counted.

## Considered Options

- **(A)** Keep the clock setting on every state, required.
- **(B)** Keep it, but optional.
- **(C) ✓** Remove it. Each SLA type declares `pauseWhen`, `resumeWhen` and
  `completedWhen`.

## Decision Outcome

Chosen option: C. Every workflow SLA type pauses while a task is
`awaiting_client` or `awaiting_verification`, and completes when it's
`completed` or `cancelled`. This replaces
[Decision 10](workflow-0010-slaclock-required-on-every-state.md) and
[Decision 11](workflow-0011-awaiting-states-pause-the-sla-clock.md). Decision
11's choice, that waiting pauses rather than restarts the deadline, still holds.

### Consequences

An SLA type with no `completedWhen` never completes when a task's state
changes; it stays active until it's met some other way or breached. Write
`completedWhen` on every SLA type.

## More Information

**Customization:** A state that treats client non-response differently changes
the SLA type's `pauseWhen` with an overlay.

From [workflow-architecture](../workflow-architecture.md).
