---
description: "Caseworker tasks: how they're created, assigned, tracked against deadlines and completed."
---

# Workflow Domain

The Workflow domain manages the lifecycle of caseworker tasks — the discrete units of work generated during benefits processing. This document covers the domain model, task lifecycle, SLA tracking, domain events, and the design decisions behind them. Systems compared: Atlassian Jira Service Management (JSM), ServiceNow, IBM Cúram, Salesforce Government Cloud, Pegasystems (Pega), Appian, Camunda, WS-HumanTask. Regulatory standards: 7 CFR Part 273 (SNAP), 42 CFR Part 435 (Medicaid/MAGI).

## Overview

The Workflow domain owns task creation, assignment, state transitions, SLA tracking, and the domain events that drive cross-domain coordination. It does not determine eligibility, manage case data, or send notices — those are downstream domain concerns that subscribe to workflow events.

The primary object is the **Task** — a unit of work assigned to a caseworker, supervisor, or automated process. Tasks move through an explicit lifecycle governed by a state machine, carry deadline tracking via SLA types, and route to **Queues** that control caseworker visibility and workload distribution. All major platforms have equivalent concepts: task/work item, queue/team, and SLA/deadline tracking.

## What happens during case processing

1. When a triggering event occurs — such as an application being submitted — a caseworker task is created and assigned to the appropriate queue. The regulatory processing clock starts at this point.
2. The task is routed to a queue based on program type, geography, workload, and agency rules. Routing logic is fully replaceable per state.
3. A caseworker claims the task from the queue and begins active work.
4. The caseworker reviews submitted data, conducts required interviews, and requests and reviews documents.
5. If the caseworker is waiting for a client response or a third-party verification result, the task enters a waiting state. Client-caused delays are excluded from the agency's processing clock under federal regulations. (7 CFR § 273.2)
6. For SNAP, the agency must determine within 1 business day whether the household qualifies for the 7-day expedited track. If so, the task is moved to a higher-priority SLA track. (7 CFR § 273.2(i))
7. When a deadline approaches or supervisor involvement is needed, the task is escalated. Escalation does not pause the regulatory clock — the deadline continues running.
8. For determinations requiring supervisor sign-off, the caseworker submits the task for supervisor review. The supervisor either approves completion or returns the task for revision. (7 CFR § 275)
9. The task is marked complete. Downstream domains are notified and react accordingly.

## Regulatory requirements

### Processing deadlines

Federal law sets maximum processing timelines that begin at application receipt, not when a caseworker claims the task.

| Program | Deadline | Citation | Notes |
|---|---|---|---|
| SNAP standard | 30 calendar days | 7 CFR § 273.2(g)(1) | From application receipt date |
| SNAP expedited | 7 calendar days | 7 CFR § 273.2(i) | For households meeting expedited criteria |
| Medicaid standard | 45 calendar days | 42 CFR § 435.912 | From application receipt date |
| Medicaid disability | 90 calendar days | 42 CFR § 435.912(b) | When a disability determination is required |

### Quality control requirements

SNAP requires federal quality control audits that review a sample of cases each year. Determinations must be documented and, in many states, supervisor-reviewed before finalization. (7 CFR § 275) Medicaid has a parallel QC framework. (42 CFR Part 431, Subpart F) The workflow domain supports structured supervisor sign-off as a first-class lifecycle state to satisfy these requirements.

## Entity model

### Task

A task is the atomic unit of caseworker activity — reviewing an application, verifying a document, completing a redetermination. It represents a single, ownable piece of work with a clear beginning and end.

Key fields:
- `status` — the current lifecycle state; see [Decision 1](decisions/workflow-0001-task-state-is-explicit-not-derived.md)
- `assignedToId` — the caseworker currently responsible; null when the task is unassigned and in a queue
- `subjectType` / `subjectId` — polymorphic link to the record the task is about (application, case, document); see [Decision 7](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md)
- `taskType` — discriminator for task-type-specific lifecycle branches (e.g., fair hearing tasks alongside standard casework)
- `queueId` — the queue the task is routed to; determines caseworker visibility
- `priority` — numeric processing urgency (1=expedited, 2=high, 3=normal, 4=low); lower number = higher urgency; see [Decision 9](decisions/workflow-0009-numeric-integer-priority.md)
- `isExpedited` — whether the household qualifies for the expedited SNAP track; when true, `setPriority` sets `priority` to 1
- `slaInfo` — array of per-SLA-type deadline tracking entries; see [SLA and deadline management](#sla-and-deadline-management)
- `blockedAt` — timestamp set when the task enters an awaiting state; cleared on resume; the SLA engine uses this to calculate excluded time
- `escalatedAt` — timestamp set when the task is escalated; preserved through de-escalation for audit

All major platforms have an equivalent task/work item concept with explicit ownership, status, and deadline tracking.

### Queue

A queue is a named pool of tasks, typically organized by program type, team, or skill level. Tasks route to a queue automatically when created or released. Supervisors manage queues to balance workload.

Key fields:
- `name` — logical identifier used by routing rules (e.g., `snap-intake`, `general-intake`)
- Queue membership is determined dynamically by routing rules at claim time — workers are not members of a queue in a static sense

Queue definitions are deployment-time configuration, not runtime data. See [Decision 19](decisions/workflow-0019-queue-definitions-in-workflow-configyaml.md).

### SLA types

Each task carries one `slaInfo` entry per applicable SLA type, tracking deadline status in real time. SLA types define the duration, warning threshold, and the conditions under which the clock pauses and resumes. Multiple types can apply simultaneously — a SNAP task may acquire both a standard and expedited deadline. See [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md).

Baseline SLA types derived from federal regulations:

| SLA type | Duration | Warning threshold | Pauses when |
|---|---|---|---|
| `snap_expedited` | 7 days | 75% elapsed | `awaiting_client` or `awaiting_verification` |
| `snap_standard` | 30 days | 75% elapsed | `awaiting_client` or `awaiting_verification` |
| `medicaid_standard` | 45 days | 75% elapsed | `awaiting_client` or `awaiting_verification` |
| `medicaid_disability` | 90 days | 75% elapsed | `awaiting_client` or `awaiting_verification` |

### Metrics

Operational metrics give supervisors visibility into queue health, team performance, and compliance risk. Each metric is defined declaratively as a YAML contract artifact — specifying what data to query, how to aggregate it, what performance target to evaluate against, and which fields it can be filtered and grouped by. Workflow's task metrics list a task's `queueId` and `programType` as their dimensions, so a supervisor can read one queue's or one program's. The platform's metrics API serves them, at `/platform/metrics/workflow/{metricId}`. See [Decision 16](decisions/workflow-0016-metrics-as-yaml-contract-artifacts.md) and [Platform](../../blueprint-core/docs/concepts/platform.md#metric).

## Task lifecycle

### States

| State | Description |
|---|---|
| `pending` | In queue awaiting caseworker claim |
| `in_progress` | Claimed; actively being worked |
| `awaiting_client` | Waiting for client response; federal regulations exclude this time from the agency's deadline. See [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |
| `awaiting_verification` | Waiting for a third-party verification result. See [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |
| `escalated` | Elevated for supervisor attention; agency deadline continues running |
| `pending_review` | Submitted for supervisor sign-off before completion. See [Decision 3](decisions/workflow-0003-pendingreview-as-a-dedicated-supervisor-sign-off-state.md) |
| `completed` | Work finished |
| `cancelled` | Task abandoned; supervisors can reopen |

Each SLA type says when its deadline pauses and completes: every workflow SLA type pauses while a task is `awaiting_client` or `awaiting_verification`, and completes when it's `completed` or `cancelled`. See [Decision 20](decisions/workflow-0020-deadlines-pause-and-complete-through-sla-types.md).

### Key transitions

- **`claim`**: `pending` → `in_progress` — caseworker takes ownership from the queue; sets `assignedToId`
- **`await-client`**: `in_progress` → `awaiting_client` — caseworker waiting on client; pauses SLA clock
- **`await-verification`**: `in_progress` → `awaiting_verification` — caseworker waiting on third-party data; pauses SLA clock
- **`resume`**: `awaiting_*` → `in_progress` — caseworker resumes after receiving external input; clock resumes
- **`auto-resume`**: `awaiting_verification` → `in_progress` — automated callback from a verification service; see [Decision 6](decisions/workflow-0006-automated-verification-uses-a-dedicated-system-triggered-transition.md)
- **`escalate`**: `pending` | `in_progress` → `escalated` — caseworker or supervisor escalates; re-evaluates priority via `setPriority`
- **`de-escalate`**: `escalated` → `pending` — supervisor resolves escalation; returns to queue for re-claim
- **`submit-for-review`**: `in_progress` → `pending_review` — caseworker requests supervisor sign-off
- **`approve`**: `pending_review` → `completed` — supervisor approves
- **`return-to-worker`**: `pending_review` → `in_progress` — supervisor returns for revision; task stays with same caseworker
- **`complete`**: `in_progress` → `completed` — caseworker marks work done without supervisor review
- **`cancel`**: `pending` | `in_progress` | `escalated` → `cancelled` — supervisor only; see [Decision 5](decisions/workflow-0005-cancel-is-supervisor-only-no-notify-effect.md)
- **`reopen`**: `cancelled` → `pending` — supervisor reinstates; clears assignment for fresh routing
- **`set-priority`**: any active state — supervisor manually overrides priority

Timer-triggered transitions fire automatically when durations elapse. See [Decision 4](decisions/workflow-0004-calendartype-is-explicit-per-timer-transition.md).

### Reactive behavior

Task creation and field-change reactions are handled via event subscriptions in the state machine's `on:` block, not special lifecycle hooks. When a task is created, `assignToQueue` and `setPriority` run and initial timers are scheduled. When `isExpedited` or `programType` change via PATCH, priority is re-evaluated. Transition-internal field changes do not trigger the update subscription.

## SLA and deadline management

Each task carries one `slaInfo` record per applicable SLA type. The baseline types are derived from federal regulatory deadlines. See [Decision 12](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md) for why they live in a separate file, [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) for multiple simultaneous deadlines, [Decision 14](decisions/workflow-0014-pausewhen-resumewhen-per-sla-type.md) for per-type pause conditions.

## Domain events

Every state machine transition emits an immutable domain event. Events are the audit trail required by federal QC regulations and the integration surface for cross-domain coordination — other domains subscribe to workflow events rather than polling task state. See [Decision 15](decisions/workflow-0015-the-audit-trail-is-immutable.md).

### Event catalog

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `task.claimed` | Signals a caseworker has taken ownership; downstream domains open associated records | `claim` transition | Intake |
| `task.completed` | Signals casework is finished | `complete` or `approve` | Case management, communications |
| `task.cancelled` | Signals the task will not be completed; downstream domains should cancel associated work | `cancel` | Intake, communications |
| `task.escalated` | Signals supervisor attention is needed | `escalate` | Supervisors, operational dashboards |
| `task.priority_changed` | Records priority overrides for audit and dashboard refresh | `set-priority` | Operational dashboards |
| `task.sla_breached` | Signals a regulatory deadline has passed | SLA timer | Supervisors, compliance reporting |

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `workflow-openapi.yaml` — Tasks, Queues |
| State machine | `workflow-state-machine.yaml` — States, transitions, guards, steps |
| SLA types | `workflow-sla-types.yaml` — Baseline SLA types for SNAP and Medicaid |
| Metrics | `workflow-metrics.yaml` — Baseline operational metrics |
| Config | `workflow-config.yaml` — Queue catalog and deployment-time configuration |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Task state is explicit, not derived](decisions/workflow-0001-task-state-is-explicit-not-derived.md) | State is a first-class stored field, changed only via named transitions |
| 2 | [`awaiting_client` and `awaiting_verification` as separate states](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) | Federal regulations treat client-caused and agency-caused delays differently |
| 3 | [`pending_review` as dedicated supervisor sign-off state](decisions/workflow-0003-pendingreview-as-a-dedicated-supervisor-sign-off-state.md) | QC regulations require structured approval before determination |
| 4 | [`calendarType` is explicit per timer transition](decisions/workflow-0004-calendartype-is-explicit-per-timer-transition.md) | Regulatory deadlines are calendar days; staffing SLAs are business hours — conflating them produces incorrect enforcement |
| 5 | [`cancel` is supervisor-only; no `notify` effect](decisions/workflow-0005-cancel-is-supervisor-only-no-notify-effect.md) | Cancellation has federal reporting implications; notification is a consumer concern |
| 6 | [Automated verification uses a dedicated system-triggered transition](decisions/workflow-0006-automated-verification-uses-a-dedicated-system-triggered-transition.md) | Keeps automated callbacks distinguishable from human actions in the audit trail |
| 7 | [Guards on `taskType` enable multiple lifecycles per state machine](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md) | One API surface and shared infrastructure serving multiple task types |
| 8 | [Routing and priority procedures are independently replaceable](decisions/workflow-0008-routing-and-priority-procedures-are-independently-replaceable.md) | Routing logic varies significantly across states |
| 9 | [Numeric integer priority](decisions/workflow-0009-numeric-integer-priority.md) | Integer enables correct sort order; matches JSM, ServiceNow, IBM Cúram |
| 10 | [`slaClock` required on every state](decisions/workflow-0010-slaclock-required-on-every-state.md) | No default prevents silent regressions when new states are added. Superseded by Decision 20. |
| 11 | [`awaiting_*` states pause the SLA clock](decisions/workflow-0011-awaiting-states-pause-the-sla-clock.md) | Federal SNAP regulations treat client-caused delays as excluded time. Superseded by Decision 20. |
| 12 | [SLA type definitions are independently replaceable](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md) | Deadline values vary by program mix |
| 13 | [Multiple SLA types can apply per task](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) | A SNAP task may become expedited after creation — both deadlines apply |
| 14 | [`pauseWhen`/`resumeWhen` per SLA type](decisions/workflow-0014-pausewhen-resumewhen-per-sla-type.md) | Different SLA types can pause on different conditions |
| 15 | [The audit trail is immutable](decisions/workflow-0015-the-audit-trail-is-immutable.md) | Federal QC reviews and fair hearings require an unaltered history |
| 16 | [Metrics as YAML contract artifacts](decisions/workflow-0016-metrics-as-yaml-contract-artifacts.md) | Metric definitions are explicit, versionable, and portable |
| 17 | [Duration metrics via event pairs](decisions/workflow-0017-duration-metrics-via-event-pairs.md) | New duration measurements can be defined without schema changes |
| 18 | [Pre-aggregation is an adapter-layer concern](decisions/workflow-0018-pre-aggregation-is-an-adapter-layer-concern.md) | On-demand computation is simpler for the baseline; states add pre-aggregation in adapters |
| 19 | [Queue definitions in `workflow-config.yaml`](decisions/workflow-0019-queue-definitions-in-workflow-configyaml.md) | Queues are deployment-time configuration, not runtime data |
| 20 | [Deadlines pause and complete through SLA types](decisions/workflow-0020-deadlines-pause-and-complete-through-sla-types.md) | Each SLA type says when its deadline pauses and completes; states carry no clock setting |

---

## Customization

### Baseline constraints

| Element | Reason | Decision |
|---|---|---|
| `status` field on Task | Required for state machine evaluation; removing it breaks transition enforcement | [Decision 1](decisions/workflow-0001-task-state-is-explicit-not-derived.md) |
| `slaInfo` array on Task | Required for regulatory deadline tracking; removing it breaks SLA enforcement | [Decision 13](decisions/workflow-0013-multiple-sla-types-can-apply-per-task.md) |
| Named transition endpoints | Required for audit trail integrity and guard enforcement | — |
| `awaiting_client` / `awaiting_verification` distinction | Required for correct federal SLA reporting — client-caused vs. agency-caused delays are treated differently | [Decision 2](decisions/workflow-0002-awaitingclient-and-awaitingverification-as-separate-first-class-states.md) |

### State machine

States can add transitions, extend guards, add steps to existing transitions, and add task-type-specific states via overlay. Task-type-specific transitions should be guarded on `object.taskType` to scope them appropriately. See [Decision 7](decisions/workflow-0007-guards-on-tasktype-enable-multiple-lifecycles-per-state.md).

### Routing and priority rules

The `assignToQueue` and `setPriority` procedures are the primary overlay targets for routing behavior. States replace individual procedures without modifying lifecycle logic. The `first-match-wins` evaluation model is used — rules are evaluated in declaration order and the first match wins.

### SLA types

States replace or extend `workflow-sla-types.yaml` entirely, with an overlay or an SLA types file of their own in the workflow domain; a domain's SLA types are every one its files define, and an id two of them define is refused. Baseline types are illustrative — SNAP and Medicaid deadline values may differ by state based on regulatory interpretation and program waivers. See [Decision 12](decisions/workflow-0012-sla-type-definitions-are-independently-replaceable.md).

### Metrics

States replace or extend `workflow-metrics.yaml`, with an overlay or a metrics file of their own in the workflow domain; a metric id two of them define is refused. `targets` values can be overridden to reflect state-specific performance goals without changing metric definitions.

## Out of scope

| Capability | Domain | Notes |
|---|---|---|
| Eligibility rules and approval/denial decisions | Eligibility | Workflow tracks task progress; eligibility determines outcomes |
| Notice and letter generation | Communications | Communications domain subscribes to workflow events |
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
| Notification on state change | Configurable push notifications on escalation, block, completion | **Not in scope** — handled by the Communications domain subscribing to workflow events |

### Reporting and analytics

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Operational reporting | Built-in reports on caseload, productivity, backlog (JSM, ServiceNow, Pega, Appian, IBM Cúram) | **Not in scope** — a reporting-domain concern; workflow metrics provide the raw data |
| Fair hearing / appeals tracking | Dedicated workflow with hearing date scheduling and statutory deadlines (IBM Cúram, Pega, ServiceNow) | **Planned** — depends on task type as lifecycle discriminator |

## References

- Regulatory: [7 CFR Part 273](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-273) (SNAP), [42 CFR Part 435](https://www.ecfr.gov/current/title-42/chapter-IV/subchapter-C/part-435) (Medicaid)
- Standards: [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/), [WS-HumanTask](https://www.oasis-open.org/committees/tc_home.php?wg_abbrev=bpel4people), [OpenAPI 3.x](https://spec.openapis.org/oas/v3.1.0)
- Related docs: [Domain Design Overview](concepts/domain-design.md), [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md), [Behavioral Contract DSL](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md) (expression language, rule context, event subscriptions), [Case Management](case-management-architecture.md), [Scheduling](scheduling-architecture.md)
