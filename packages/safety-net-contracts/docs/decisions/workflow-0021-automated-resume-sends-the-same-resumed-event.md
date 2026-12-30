---
description: "auto-resume is the system's own action, and sends workflow.task.resumed like resume; the event's authtype and causationid tell them apart"
status: accepted
---

# Automated resume sends the same resumed event

## Context and Problem Statement

How the audit trail tells a task the system resumed from one a caseworker
resumed. [Decision 6](workflow-0006-automated-verification-uses-a-dedicated-system-triggered-transition.md)
chose a separate `auto-resume` action, guarded by a `callerIsSystem` condition,
that sends its own event, `workflow.task.system_resumed`, carrying the
verification's source and result. With the events defined in AsyncAPI
contracts, `auto-resume` could instead keep its own action but send
`workflow.task.resumed`, the event `resume` sends.

## Decision Drivers

- Every event's envelope records who caused it: `authid`, the caller's id,
  and `authtype`, what kind of caller it was, such as `user` or `system`
  ([event actor provenance](../../../blueprint-core/docs/decisions/identity-access-0003-event-actor-provenance.md)).
  A resume by the system already differs from a caseworker's there.
- The envelope's `causationid` names the event that caused this one, such as
  the verification timeout, which says why the task resumed.
- One event for one change means a consumer of resumptions subscribes to one
  event, not two.
- A guard's `actors: [system]` already admits only the system, so a
  `callerIsSystem` condition repeats it.

## Considered Options

- **(A)** A separate `auto-resume` action that sends
  `workflow.task.system_resumed`, as Decision 6 chose.
- **(B) ✓** A separate `auto-resume` action, guarded by `actors: [system]`,
  that sends `workflow.task.resumed` with a `causationid`.
- **(C)** One `resume` action that also admits the system.

## Decision Outcome

Chosen option: B. `auto-resume` moves a task from `awaiting_verification` to
`in_progress`, as only the system may, and sends `workflow.task.resumed` with
the `causationid` its request gives. The verification timeout calls it with
the timer event's id. `resume` stays for the assigned worker or a supervisor,
from either awaiting state. This replaces
[Decision 6](workflow-0006-automated-verification-uses-a-dedicated-system-triggered-transition.md).
Decision 6's choice, that the system resumes a task through an action of its
own, still holds.

### Consequences

To tell an automated resume from a caseworker's, read the event's `authtype`
and `causationid`, not its type. The event doesn't carry the verification's
result; follow `causationid` to the event that has it. Only the timeout calls
`auto-resume`; a verification result arriving doesn't resume the task.

## More Information

From [workflow-architecture](../workflow-architecture.md).
