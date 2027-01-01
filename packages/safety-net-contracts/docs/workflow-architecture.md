---
description: "Caseworker tasks: how they're created, assigned, tracked against deadlines and completed."
---

# Workflow Domain

The Workflow domain manages the lifecycle of caseworker tasks — the discrete units of work generated during benefits processing. This document covers the domain model, task lifecycle, SLA (service-level agreement: here, a deadline a task is tracked against) tracking, domain events, and the design decisions behind them. Systems compared: Atlassian Jira Service Management (JSM), ServiceNow, IBM Cúram, Salesforce Government Cloud, Pegasystems (Pega), Appian, Camunda, WS-HumanTask. Regulatory standards: 7 CFR Part 273 (SNAP), 42 CFR Part 435 (Medicaid/MAGI).

## Overview

The Workflow domain owns task creation, assignment, state transitions, SLA tracking, and the domain events that drive cross-domain coordination. It does not determine eligibility, manage case data, or send notices — those belong to other domains, which can subscribe to workflow events.

The primary object is the **Task** — a unit of work assigned to a caseworker, supervisor, or automated process. Tasks move through an explicit lifecycle governed by a state machine, carry deadline tracking via SLA types, and route to **Queues** that control caseworker visibility and workload distribution. All major platforms have equivalent concepts: task/work item, queue/team, and SLA/deadline tracking.

## What happens during case processing

1. When an application is submitted (`intake.application.submitted`), workflow creates an `application_review` task for it. A task tracks a regulatory deadline through the SLA types it's created with; see [SLA types](#sla-types). Not built yet: the review task is created with none, so it has no SLA deadline, and the SLA warning and breach timers aren't scheduled for it.
2. The task is routed to a queue. The baseline routes on the programs applied for: a SNAP-only application goes to `snap-intake`, anything else to `general-intake`. States replace the routing procedure to route on geography, workload or their own rules.
3. A caseworker claims the task from the queue and begins active work. Intake reacts to the claim by opening the application for review and creating its interview record.
4. The caseworker reviews submitted data, conducts required interviews, and requests and reviews documents.
5. If the caseworker is waiting for a client response or a third-party verification result, the task enters a waiting state. Every baseline SLA type pauses its deadline in both waiting states, whether the client or a third party is the one being waited on.
6. For SNAP, the agency must identify households that qualify for the 7-day expedited track when they apply (7 CFR § 273.2(i)(2)); a deadline for screening, such as one business day, is a state's choice. When eligibility screening finds that it does (`eligibility.determination.expedited`), workflow sets `isExpedited` on the review task, which raises its `priority` to 1. The task's SLA types don't change: they're fixed when the task is created.
7. When a deadline approaches or supervisor involvement is needed, the task is escalated, by a person or by a timer. Escalation does not pause the regulatory clock — the deadline continues running.
8. When a determination needs supervisor sign-off (`intake.application.approval_needed`), the review task moves to `pending_review` and workflow creates a `determination_approval` task for a supervisor. The approval task is routed like any other, to `snap-intake` or `general-intake`, and a caseworker as well as a supervisor can claim it. If the supervisor rejects the determination, the review task returns to the caseworker.
9. When intake closes the application, workflow approves the review task if it's `pending_review`, completes it if it's `in_progress`, or cancels it if it's still `pending`, and completes any `determination_approval` task. Completing a task emits `workflow.task.completed`. Not built yet: a domain that reacts to it, and completing an approval task no one has claimed: `complete` works only from `in_progress`, so the call is refused and the task stays `pending`.

## Regulatory requirements

### Processing deadlines

Federal law sets maximum processing timelines that begin at application receipt, not when a caseworker claims the task.

| Program | Deadline | Citation | Notes |
|---|---|---|---|
| SNAP standard | 30 calendar days | 7 CFR § 273.2(g)(1) | From application receipt date |
| SNAP expedited | 7 calendar days | 7 CFR § 273.2(i)(3) | For households meeting expedited criteria |
| Medicaid standard | 45 calendar days | 42 CFR § 435.912(c)(3) | From application receipt date |
| Medicaid disability | 90 calendar days | 42 CFR § 435.912(c)(3) | When the applicant applies on the basis of disability |

### Quality control requirements

SNAP's quality control reviews a sample of cases each year (7 CFR Part 275), and Medicaid has a parallel quality control program (42 CFR Part 431, Subpart P). Neither prescribes an approval workflow; many states have supervisors review determinations before they're final. The workflow domain supports that review as a lifecycle state, `pending_review`, and keeps each step as an event a reviewer can read back.

## Entity model

### Task

A task is the atomic unit of caseworker activity — reviewing an application, verifying a document, completing a redetermination. It represents a single, ownable piece of work with a clear beginning and end.

Key fields:
- `status` — the current lifecycle state; see [Decision 1](decisions/workflow-0001-task-state-is-explicit-not-derived.md)
- `assignedToId` — the caseworker currently responsible; null when the task is unassigned and in a queue
- `subjectType` / `subjectId` — polymorphic link to the record the task is about (`application`, `case`, `document`, `appointment`)
- `taskType` — an open string naming the kind of work, such as `application_review` or `determination_approval`; [guards](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#state-machine-files--state-machineyaml) can use it for task-type-specific lifecycle branches; see [Decision 7](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md)
- `programType` — the program a standalone task is for; routing uses it when the task isn't linked to an application
- `queueId` — the queue the task is routed to; determines caseworker visibility
- `priority` — numeric processing urgency (1=expedited, 2=high, 3=normal, 4=low); lower number = higher urgency; see [Decision 9](decisions/workflow-0009-numeric-integer-priority.md)
- `isExpedited` — whether the household qualifies for the expedited SNAP track; when true, `setPriority` sets `priority` to 1, otherwise 3
- `slaInfo` — array of per-SLA-type deadline tracking entries; see [SLA and deadline management](#sla-and-deadline-management)
- `slaDeadline` — the earliest deadline among the task's running `slaInfo` entries; the SLA warning and breach timers are scheduled from it
- `blockedAt` — timestamp set when the task enters an awaiting state; cleared on resume
- `escalatedAt` — timestamp set when the task is escalated: `escalate` sets it each time, and `sla-escalate` sets it only if it's empty; kept through de-escalation for audit
- `cancelledAt` — timestamp set when the task is cancelled; cleared on reopen
- `outcome` / `completionNotes` / `completedAt` — recorded on `complete` or `approve`

All major platforms have an equivalent task/work item concept with explicit ownership, status, and deadline tracking.

### Queue

A queue is a named pool of tasks, typically organized by program type, team, or skill level. The `assignToQueue` procedure sets a task's `queueId` when the task is created, released, de-escalated or reopened, and again when its `programType` or `queueId` changes through PATCH. Because it runs on a `queueId` change, a `queueId` set by PATCH is replaced by the routing rule's choice. Supervisors can move a task to another queue with `assign`, whose change the routing doesn't undo.

Key fields:
- `name` — logical identifier used by routing rules (e.g., `snap-intake`, `general-intake`)
- `description` — what the queue is for

Workers are not members of a queue: a task belongs to a queue, and any caseworker can claim it. The baseline queues, `snap-intake` and `general-intake`, are deployment-time configuration in `workflow-config.yaml`. The API also has `createQueue`, `updateQueue` and `deleteQueue` for queues added or changed at runtime. See [Decision 19](decisions/workflow-0019-queue-definitions-in-workflow-configyaml.md).

### SLA types

Each task carries one `slaInfo` entry per applicable SLA type, tracking deadline status in real time. [SLA types](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#sla-types) define the duration, warning threshold, and the conditions under which the clock pauses and completes. A task gets the SLA types its creator lists in `slaInfo`, plus any whose `autoAssignWhen` condition matches it; the baseline types have no `autoAssignWhen`. Multiple types can apply at once. A task's SLA types are fixed when it's created: a SNAP task that becomes expedited later keeps the types it was created with. See [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md).

Baseline SLA types derived from federal regulations, in `workflow-sla-types.yaml`:

| SLA type | Duration | Warning threshold | Pauses when | Completes when |
|---|---|---|---|---|
| `snap_expedited` | 7 days | 75% elapsed | `awaiting_client` or `awaiting_verification` | `completed` or `cancelled` |
| `snap_standard` | 30 days | 75% elapsed | `awaiting_client` or `awaiting_verification` | `completed` or `cancelled` |
| `medicaid_standard` | 45 days | 75% elapsed | `awaiting_client` or `awaiting_verification` | `completed` or `cancelled` |
| `medicaid_disability` | 90 days | 75% elapsed | `awaiting_client` or `awaiting_verification` | `completed` or `cancelled` |

The two warning rules are separate: an SLA entry's status turns to `warning` once 75% of its duration has passed, while the state machine's `sla_warning` timer escalates the task 48 hours before its `slaDeadline`.

### Metrics

Operational metrics give supervisors visibility into queue health, team performance, and compliance risk. Each metric is defined declaratively as a YAML contract artifact — specifying what data to query, how to aggregate it, what performance target to evaluate against, and which fields it can be filtered and grouped by. Two of them, Tasks in Queue (`tasks_in_queue`) and SLA Breach Rate (`sla_breach_rate`), list a task's `queueId` and `programType` as their dimensions, so a supervisor can read one queue's or one program's. The platform's metrics API serves them at `/metrics/workflow/{metricId}` on the platform API (`PLATFORM_URL`). See [Decision 16](decisions/workflow-0016-metrics-as-yaml-contract-artifacts.md) and [Platform](../../blueprint-core/docs/administer/configuring.md#add-a-metric).

## Task lifecycle

### States

| State | Description |
|---|---|
| `pending` | In queue awaiting caseworker claim |
| `in_progress` | Claimed; actively being worked |
| `awaiting_client` | Waiting for client response; the baseline SLA types pause while a task is here. See [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |
| `awaiting_verification` | Waiting for a third-party verification result. See [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |
| `escalated` | Elevated for supervisor attention; agency deadline continues running |
| `pending_review` | Submitted for supervisor sign-off before completion. See [Decision 3](decisions/workflow-0003-pendingreview-as-a-dedicated-supervisor-sign-off-state.md) |
| `completed` | Work finished |
| `cancelled` | Task abandoned; supervisors can reopen |

Each SLA type says when its deadline pauses and completes: every workflow SLA type pauses while a task is `awaiting_client` or `awaiting_verification`, and completes when it's `completed` or `cancelled`. See [Decision 20](decisions/workflow-0020-deadlines-pause-and-complete-through-sla-types.md).

### Key transitions

- **`claim`**: `pending` → `in_progress` — caseworker or supervisor takes an unassigned task; sets `assignedToId` to the caller
- **`release`**: `in_progress` → `pending` — the assigned worker returns the task to the queue; clears `assignedToId`, then re-routes and re-prioritizes it
- **`await-client`**: `in_progress` → `awaiting_client` — the assigned worker is waiting on the client; pauses the SLA clock and starts the 30-day client timeout
- **`await-verification`**: `in_progress` → `awaiting_verification` — the assigned worker is waiting on third-party data; pauses the SLA clock and starts the 7-day verification timeout
- **`resume`**: `awaiting_*` → `in_progress` — the assigned worker or a supervisor resumes after receiving external input; the clock resumes
- **`auto-resume`**: `awaiting_verification` → `in_progress` — system only, when the verification timeout fires. Not built yet: resuming when a verification result arrives. See [Decision 21](decisions/workflow-0021-automated-resume-sends-the-same-resumed-event.md)
- **`escalate`**: `pending` | `in_progress` → `escalated` — the assigned worker, or any supervisor, escalates with a reason; re-evaluates priority via `setPriority`
- **`sla-escalate`**: `pending` | `in_progress` | `escalated` → `escalated` — system only, when a deadline timer fires; emits `sla_breached` when the breach timer fires (reason `sla_deadline_exceeded`), otherwise `escalated`
- **`de-escalate`**: `escalated` → `pending` — supervisor resolves escalation; re-routes and re-prioritizes the task for re-claim
- **`submit-for-review`**: `in_progress` | `escalated` → `pending_review` — the assigned worker, or the system, requests supervisor sign-off
- **`approve`**: `pending_review` → `completed` — supervisor or system approves, recording the outcome
- **`return-to-worker`**: `pending_review` → `in_progress` — supervisor or system returns the task for revision; it stays with the same caseworker
- **`complete`**: `in_progress` → `completed` — the assigned worker, or the system, marks work done without supervisor review; can create a follow-up task for the same subject in the same queue
- **`cancel`**: `pending` | `in_progress` | `escalated` → `cancelled` — supervisor or system; see [Decision 22](decisions/workflow-0022-supervisors-and-the-system-can-cancel.md)
- **`auto-cancel`**: `awaiting_client` → `cancelled` — system only, when the client timeout fires; the reason is `client_unresponsive`
- **`reopen`**: `cancelled` → `pending` — supervisor reinstates; clears `cancelledAt`, then re-routes and re-prioritizes the task
- **`assign`**: any state but `completed` and `cancelled`, no state change — supervisor assigns the task to a caseworker and can move it to another queue
- **`set-priority`**: any state but `completed` and `cancelled`, no state change — supervisor manually overrides priority

### Timers

The state machine schedules five [timers](../../blueprint-core/docs/concepts/timers.md). Each fires an event the machine itself handles. See [Decision 4](decisions/workflow-0004-calendartype-is-explicit-per-timer-transition.md).

| Timer | Scheduled | Fires | Then |
|---|---|---|---|
| `creation_deadline` | On create | 72 business hours later | `sla-escalate` with reason `deadline_exceeded`; claiming the task doesn't cancel it |
| `sla_warning` | On create and on resume, and when `slaDeadline` changes, if the task has an `slaDeadline` | 48 hours before `slaDeadline` | `sla-escalate` with reason `sla_deadline_approaching` |
| `sla_breach` | Same as `sla_warning` | At `slaDeadline` | `sla-escalate` with reason `sla_deadline_exceeded` |
| `client_timeout` | On `await-client` | 30 calendar days later | `auto-cancel` |
| `verification_timeout` | On `await-verification` | 7 calendar days later | `auto-resume` |

Entering an awaiting state cancels the SLA warning and breach timers; resuming schedules them again at the deadline the pause moved. Resuming also cancels the client and verification timeouts.

### Reactive behavior

Task creation and field-change reactions are handled via event subscriptions in the state machine's [`on:`](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#event-model) block, not special lifecycle hooks. When a task is created, `assignToQueue` and `setPriority` run and its timers are scheduled. When `isExpedited` or `programType` changes through PATCH, priority is re-evaluated; when `programType` or `queueId` changes, the task is re-routed. Changes an action makes itself do not trigger the update subscription.

Workflow also reacts to other domains' events:

| Event | What workflow does |
|---|---|
| `intake.application.submitted` | Creates an `application_review` task for the application |
| `intake.application.approval_needed` | Submits the review task for review and creates a `determination_approval` task |
| `intake.application.determination_rejected` | Returns the review task to the worker and completes the approval task |
| `intake.application.closed` | Approves the `application_review` task if it's `pending_review`, completes it if `in_progress`, cancels it if `pending`; completes any `determination_approval` task |
| `eligibility.determination.expedited` | Sets `isExpedited` on the review task |

## SLA and deadline management

Each task carries one `slaInfo` record per applicable SLA type. The baseline types are derived from federal regulatory deadlines. See [Decision 12](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md) for why they live in a separate file, [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) for multiple simultaneous deadlines, [Decision 14](decisions/workflow-0014-pausewhen-resumewhen-per-sla-type.md) for per-type pause conditions.

## Domain events

Every action emits an immutable domain event. Events are the task's [audit trail](../../blueprint-core/docs/patterns/audit-trail.md), which quality control reviews and fair hearings can read, and the integration surface for cross-domain coordination — other domains subscribe to workflow events rather than polling task state. See [Decision 15](decisions/workflow-0015-the-audit-trail-is-immutable.md).

### Event catalog

Each event's full name is `workflow.task.` followed by the name below. Creating or updating a task also sends `workflow.task.created` and `workflow.task.updated`.

| Event | Emitted by | Data | Subscribers |
|---|---|---|---|
| `claimed` | `claim` | `assignedToId` | Intake: opens the application and creates its interview |
| `released` | `release` | `reason` | — |
| `assigned` | `assign` | `assignedToId`, `queueId` | — |
| `awaiting_client` | `await-client` | — | — |
| `awaiting_verification` | `await-verification` | — | — |
| `resumed` | `resume`, `auto-resume` | — | — |
| `escalated` | `escalate`, `sla-escalate` | `reason` | — |
| `sla_breached` | `sla-escalate`, when the breach timer fires (reason `sla_deadline_exceeded`) | `reason` | — |
| `de_escalated` | `de-escalate` | — | — |
| `submitted_for_review` | `submit-for-review` | — | — |
| `approved` | `approve` | `outcome` | — |
| `returned_to_worker` | `return-to-worker` | `reason` | — |
| `completed` | `complete` | `outcome` | — |
| `cancelled` | `cancel`, `auto-cancel` | `reason` | — |
| `reopened` | `reopen` | `reason` | — |
| `priority_changed` | `set-priority` | `priority`, `reason` | — |

Workflow's metrics read these events too; see [Metrics](#metrics).

Intake subscribes only to `claimed`. Not built yet: case management and communication reacting to task completion and cancellation, and dashboards and compliance reporting reading escalations, breaches and priority changes. Neither case management nor communication has a state machine yet.

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `workflow-openapi.yaml` — Tasks, Queues |
| Schemas | `workflow-schema.yaml` — Task and Queue fields |
| State machine | `workflow-state-machine.yaml` — States, transitions, guards, steps |
| SLA types | `workflow-sla-types.yaml` — Baseline SLA types for SNAP and Medicaid |
| Metrics | `workflow-metrics.yaml` — Baseline operational metrics |
| Config | `workflow-config.yaml` — Queue catalog |
| Config schema | `workflow-config-schema.yaml` — What `workflow-config.yaml` may hold |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Task state is explicit, not derived](decisions/workflow-0001-task-state-is-explicit-not-derived.md) | State is a first-class stored field, changed only via named transitions |
| 2 | [`awaiting_client` and `awaiting_verification` as separate states](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) | Federal regulations treat client-caused and agency-caused delays differently |
| 3 | [`pending_review` as dedicated supervisor sign-off state](decisions/workflow-0003-pendingreview-as-a-dedicated-supervisor-sign-off-state.md) | Many states require supervisor sign-off before a determination is final |
| 4 | [`calendarType` is explicit per timer transition](decisions/workflow-0004-calendartype-is-explicit-per-timer-transition.md) | Regulatory deadlines are calendar days; staffing SLAs are business hours — conflating them produces incorrect enforcement |
| 5 | [`cancel` is supervisor-only; no `notify` effect](decisions/workflow-0005-cancel-is-supervisor-only-no-notify-effect.md) | Cancellation has federal reporting implications; notification is a consumer concern. Superseded by Decision 22. |
| 6 | [Automated verification uses a dedicated system-triggered transition](decisions/workflow-0006-automated-verification-uses-a-dedicated-system-triggered-transition.md) | Keeps automated callbacks distinguishable from human actions in the audit trail. Superseded by Decision 21. |
| 7 | [Guards on `taskType` enable multiple lifecycles per state machine](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md) | One API surface and shared infrastructure serving multiple task types |
| 8 | [Routing and priority procedures are independently replaceable](decisions/workflow-0008-routing-and-priority-procedures-are-independently-replaceable.md) | Routing logic varies significantly across states |
| 9 | [Numeric integer priority](decisions/workflow-0009-numeric-integer-priority.md) | Integer enables correct sort order; matches JSM, ServiceNow, IBM Cúram |
| 10 | [`slaClock` required on every state](decisions/workflow-0010-slaclock-required-on-every-state.md) | No default prevents silent regressions when new states are added. Superseded by Decision 20. |
| 11 | [`awaiting_*` states pause the SLA clock](decisions/workflow-0011-awaiting-states-pause-the-sla-clock.md) | Federal SNAP regulations treat client-caused delays as excluded time. Superseded by Decision 20. |
| 12 | [SLA type definitions are independently replaceable](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md) | Deadline values vary by program mix |
| 13 | [Multiple SLA types can apply per task](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) | A task can track several regulatory deadlines at once |
| 14 | [`pauseWhen`/`resumeWhen` per SLA type](decisions/workflow-0014-pausewhen-resumewhen-per-sla-type.md) | Different SLA types can pause on different conditions |
| 15 | [The audit trail is immutable](decisions/workflow-0015-the-audit-trail-is-immutable.md) | Federal QC reviews and fair hearings require an unaltered history |
| 16 | [Metrics as YAML contract artifacts](decisions/workflow-0016-metrics-as-yaml-contract-artifacts.md) | Metric definitions are explicit, versionable, and portable |
| 17 | [Duration metrics via event pairs](decisions/workflow-0017-duration-metrics-via-event-pairs.md) | New duration measurements can be defined without schema changes |
| 18 | [Pre-aggregation is an adapter-layer concern](decisions/workflow-0018-pre-aggregation-is-an-adapter-layer-concern.md) | On-demand computation is simpler for the baseline; states add pre-aggregation in adapters |
| 19 | [Queue definitions in `workflow-config.yaml`](decisions/workflow-0019-queue-definitions-in-workflow-configyaml.md) | Queues are deployment-time configuration, not runtime data |
| 20 | [Deadlines pause and complete through SLA types](decisions/workflow-0020-deadlines-pause-and-complete-through-sla-types.md) | Each SLA type says when its deadline pauses and completes; states carry no clock setting |
| 21 | [Automated resume sends the same resumed event](decisions/workflow-0021-automated-resume-sends-the-same-resumed-event.md) | `auto-resume` is the system's own action and sends `workflow.task.resumed`, like `resume`; the event's `authtype` and `causationid` tell them apart |
| 22 | [Supervisors and the system can cancel](decisions/workflow-0022-supervisors-and-the-system-can-cancel.md) | `cancel` admits a supervisor or the system, never a caseworker; no `notify` effect |

---

## Customization

### Baseline constraints

| Element | Reason | Decision |
|---|---|---|
| `status` field on Task | Required for state machine evaluation; removing it breaks transition enforcement | [Decision 1](decisions/workflow-0001-task-state-is-explicit-not-derived.md) |
| `slaInfo` array on Task | Required for regulatory deadline tracking; removing it breaks SLA enforcement | [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) |
| Named transition endpoints | Required for audit trail integrity and guard enforcement | — |
| `awaiting_client` / `awaiting_verification` distinction | Tells caseworkers and reports why a task is waiting. Every baseline SLA type pauses on both states, so the deadline treats them the same | [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |

### State machine

An adopting state can add transitions, extend guards, add steps to existing transitions, and add task-type-specific states via [overlay](../../blueprint-core/docs/guides/overlay-guide.md#state-machine-targets). Task-type-specific transitions should be guarded on `object.taskType` to scope them appropriately. See [Decision 7](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md).

### Routing and priority rules

The `assignToQueue` and `setPriority` [procedures](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#function-model) — named step lists the state machine runs with `call:` — are the primary overlay targets for routing behavior. An adopting state replaces individual procedures without modifying lifecycle logic. Each baseline procedure is a single condition: `assignToQueue` sends SNAP-only work to `snap-intake` and everything else to `general-intake`; `setPriority` sets 1 for an expedited task and 3 otherwise.

### SLA types

An adopting state can change or replace `workflow-sla-types.yaml`, with an overlay or an SLA types file of its own in the workflow domain; a domain's SLA types are every one its files define, and validation fails when two files define the same id. Baseline types are illustrative — SNAP and Medicaid deadline values may differ by state based on regulatory interpretation and program waivers. See [Decision 12](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md).

### Metrics

An adopting state can change or replace `workflow-metrics.yaml`, with an overlay or a metrics file of its own in the workflow domain; validation fails when two files define the same metric id. `targets` values can be overridden to reflect state-specific performance goals without changing metric definitions.

## Out of scope

| Capability | Domain | Notes |
|---|---|---|
| Eligibility rules and approval/denial decisions | Eligibility | Workflow tracks task progress; eligibility determines outcomes |
| Notice and letter generation | Communication | Planned: communication subscribing to workflow events |
| Case data management | Case Management | Case Management owns case records; workflow tasks link to them via `subjectId` |
| Task notes and comments | Case Management | Notes belong on the case, not the task |
| Read access logging for PII/PHI | Platform (cross-cutting) | HIPAA access logging is a platform infrastructure concern |

## Capability coverage

### Workflow engine

| Capability | Industry standard | Blueprint status |
|---|---|---|
| State machine versioning | All major platforms handle in-flight task migration when definitions change (Pega case type versioning, ServiceNow flow versions) | **Adapter layer** — migration strategy depends on the adapter's persistence model |
| Multi-tier approval chains | Most platforms support L1 → L2 → director chains (Pega, ServiceNow, Appian) | **Partial** — one approval tier only; states add intermediate states via overlay |
| Parallel task processing | Fork/join for concurrent tasks on one case (ServiceNow, Pega, Appian, IBM Cúram) | **Not in scope** — parallel sub-tasks within a case are a Case Management concern |
| Task dependencies | Blocking one task on completion of another (ServiceNow, JSM, Pega) | **Planned** |

### Routing and assignment

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Skill-based routing | Route to agents matching required skills (JSM, ServiceNow, Pega, Appian) | **Planned** |
| Workload-based routing | Route to least-loaded agent (ServiceNow, Appian, Pega Get Next Work) | **Planned** |
| Pull routing / Get Next Work | Worker requests their next best assignment (Pega) | **Planned** |
| Delegation / out-of-office routing | Tasks redirect when caseworker is unavailable (JSM, ServiceNow, Pega, Appian) | **Planned** |
| Bulk reassignment | Supervisor reassigns multiple tasks at once (JSM, ServiceNow, IBM Cúram) | **Planned** |
| Weighted priority scoring | Multi-factor numeric scoring (Pega Urgency 1–100, ServiceNow urgency × impact) | **Planned** |

### SLA and deadline management

| Capability | Industry standard | Blueprint status |
|---|---|---|
| SLA goal tier | Soft target separate from hard deadline — Goal / Deadline / Passed Deadline (Pega) | **Planned** |
| Holiday calendar management | Agency-specific calendars excluding non-working days (JSM, ServiceNow, Pega) | **Planned** — required for correct regulatory deadline calculation |
| SLA retroactive recalculation | Recalculate deadlines when attributes change after creation (ServiceNow, Pega, IBM Cúram) | **Planned** |
| Deadline extensions | Formal extension process with documented justification (ServiceNow, IBM Cúram, Pega) | **Planned** |

### Access control

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Field-level access control | Caseworkers see different fields than supervisors (all major platforms) | **Not in scope** — a cross-cutting RBAC platform concern |
| Confidential case handling | Restricted-access cases and need-to-know enforcement (IBM Cúram, ServiceNow, Salesforce) | **Not in scope** — a property of the case, owned by Case Management |

### Integration and events

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Real-time event streaming / webhooks | Push notifications to external subscribers (JSM webhooks, ServiceNow Event Management) | **Not in scope** — a cross-cutting platform concern |
| Notification on state change | Configurable push notifications on escalation, block, completion | **Not in scope** — planned for the Communication domain, subscribing to workflow events |

### Reporting and analytics

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Operational reporting | Built-in reports on caseload, productivity, backlog (JSM, ServiceNow, Pega, Appian, IBM Cúram) | **Not in scope** — outside the contracts; workflow metrics provide the raw data |
| Fair hearing / appeals tracking | Dedicated workflow with hearing date scheduling and statutory deadlines (IBM Cúram, Pega, ServiceNow) | **Planned** — depends on task type as lifecycle discriminator |

## References

- Regulatory: [7 CFR Part 273](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-273) (SNAP), [42 CFR Part 435](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-C/part-435) (Medicaid)
- Standards: [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/), [WS-HumanTask](https://www.oasis-open.org/committees/tc_home.php?wg_abbrev=bpel4people), [OpenAPI 3.x](https://spec.openapis.org/oas/v3.1.0)
- Related docs: [Domain Design Overview](concepts/domain-design.md), [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md), [Behavioral Contract DSL](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md) (expression language, rule context, event subscriptions), [Case Management](case-management-architecture.md), [Scheduling](scheduling-architecture.md)
