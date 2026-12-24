---
description: "cancel admits a supervisor or the system, never a caseworker; there is still no notify effect"
status: accepted
---

# Supervisors and the system can cancel

## Context and Problem Statement

Who may cancel a task. [Decision 5](workflow-0005-cancel-is-supervisor-only-no-notify-effect.md)
restricted `cancel` to supervisors and chose no built-in `notify` effect.
Workflow also cancels a task itself: when intake closes an application whose
`application_review` task no one has claimed, the `intake.application.closed`
handler cancels that task with reason `application_closed`. That handler runs
as the system, which a supervisor-only guard refuses.

## Decision Drivers

- Caseworkers still can't cancel on their own; JSM, ServiceNow and IBM Cúram
  all restrict cancellation to privileged roles.
- Closing an application makes its unclaimed review task moot. Leaving the
  task `pending` would keep it in a queue with no work behind it.
- Every event's envelope records who caused it: `authid`, the caller's id,
  and `authtype`, what kind of caller it was
  ([event actor provenance](../../../blueprint-core/docs/decisions/identity-access-0003-event-actor-provenance.md)).
  A cancellation by the system already differs from a supervisor's there, so
  it needs no action of its own.
- Notification stays with the domains that subscribe to `workflow.task.cancelled`,
  as Decision 5 chose.

## Considered Options

- **(A)** `cancel` for supervisors only, as Decision 5 chose; the system closes
  an unclaimed task some other way.
- **(B) ✓** `cancel` admits a supervisor or the system, each in its own guard
  clause.
- **(C)** A separate system-only action, like `auto-cancel`, for cancellations
  workflow makes itself.

## Decision Outcome

Chosen option: B. `cancel` moves a task from `pending`, `in_progress` or
`escalated` to `cancelled` for a caller with the `supervisor` or `system`
role, and sends `workflow.task.cancelled` with the request's `reason`. A
caseworker is refused. There is no `notify` effect. This replaces
[Decision 5](workflow-0005-cancel-is-supervisor-only-no-notify-effect.md).

### Consequences

To tell a system cancellation from a supervisor's, read the event's
`authtype` and `reason`. `auto-cancel`, from `awaiting_client` when the client
timeout fires, stays a separate system-only action.

## More Information

**Customization:** States wanting a worker-initiated cancellation request with
supervisor approval can model it with a custom `request-cancel` state.

From [workflow-architecture](../workflow-architecture.md).
