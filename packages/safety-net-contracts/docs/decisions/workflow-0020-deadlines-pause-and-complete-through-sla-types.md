---
description: "Each SLA type says when its deadline pauses and completes; states carry no clock setting"
status: accepted
---

# Deadlines pause and complete through SLA types

## Context and Problem Statement

Where a deadline's pausing and completion are declared: on each state of the
state machine, as a clock setting of running, paused or stopped, or on each SLA
type, as conditions over the task. Each SLA type's `pauseWhen` says when it
pauses ([Decision 14](workflow-0014-pausewhen-resumewhen-per-sla-type.md)).
Beside that, a state's setting would decide only one thing: that an SLA type
with no `completedWhen` completes when the task enters a stopped state.

## Decision Drivers

- Two places for one fact can disagree, and nothing checks that they agree.
- Different deadlines on one task can pause and complete for different
  reasons ([Decision 14](workflow-0014-pausewhen-resumewhen-per-sla-type.md));
  one setting per state can't say that.
- State machines describe systems with no deadlines at all. A clock setting
  required on every state makes each of them answer a question about deadlines.
- Waiting must still pause the deadline rather than restart it, as federal SNAP
  regulations treat client-caused delays as excluded time (7 CFR § 273.2(f)).
  `pauseWhen` keeps the time already counted.

## Considered Options

- **(A)** A clock setting on every state, required.
- **(B)** A clock setting on states, optional.
- **(C) ✓** No clock setting on states. Each SLA type declares `pauseWhen`,
  `resumeWhen` and `completedWhen`.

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
