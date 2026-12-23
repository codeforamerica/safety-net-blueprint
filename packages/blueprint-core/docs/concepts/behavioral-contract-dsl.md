---
description: "The YAML language for state machines, procedures, SLA conditions and metric filters."
---

# Behavioral Contract DSL

This document is the architecture reference for the behavioral contract DSL — the YAML-based language used to define state machines, procedures, SLA conditions, and metric filters across all Safety Net Blueprint domains. It covers the three-layer DSL model, expression syntax, condition and branching syntax, function model, and event-driven execution. Standards evaluated: CNCF Serverless Workflow, OMG BPMN 2.0, OMG CMMN, W3C SCXML. Vendor systems compared: Camunda/Zeebe, AWS Step Functions, IBM BPM, and Pega.

> Supersedes the JSON Logic decision that previously appeared in the Workflow Design Reference (now consolidated into [workflow.md](../../../safety-net-contracts/docs/workflow-architecture.md)).

## Overview

The behavioral contract DSL defines the dynamic behavior layer of the blueprint — what domain objects do over their lifetime, who can act on them, and what happens in response to those actions. It is additive to the OpenAPI specs. The OpenAPI specs define the resource model: CRUD endpoints, schema shapes, and query parameters. The state machine declares lifecycle-specific transition endpoints on top of those resources — each transition becomes a `POST /{resource}/{id}/{transitionId}` endpoint that is merged into the OpenAPI spec at build time. Each machine attaches to the resource in its domain named for its `object` — the item path whose GET returns that schema — in whichever OpenAPI document declares it, so a domain's machines can govern resources in more than one document. (`apiSpec:`, which named a file, is deprecated and ignored.) Together they form a complete API contract: the OpenAPI spec describes the shape; the state machine describes who can do what, when, and what happens as a result.

The DSL appears in three artifact types across all domains:

| Artifact | Purpose | Schema |
|---|---|---|
| `*-state-machine.yaml` | Domain object lifecycle: states, authorized transitions, event subscriptions, procedures, and named handlers | [`state-machine-schema.yaml`](../../base-contracts/schemas/state-machine-schema.yaml) |
| `*-sla-types.yaml` | SLA definitions: pause/resume conditions and deadline thresholds | [`sla-types-schema.yaml`](../../base-contracts/schemas/sla-types-schema.yaml) |
| `*-metrics.yaml` | Metric definitions: filter predicates and aggregation expressions | [`metrics-schema.yaml`](../../base-contracts/schemas/metrics-schema.yaml) |

These artifacts define the behavioral contracts that all state implementations must conform to. States implement the defined behavior in their vendor system of choice (Salesforce, IBM Cúram, Camunda, etc.) — the DSL is the specification, not the runtime. The mock server provides a reference implementation for development and testing.

## Contract structure

The DSL spans three artifact types. All three share the same expression syntax, step vocabulary, and context model.

### State machine files (`*-state-machine.yaml`)

A state machine file covers one domain and may contain multiple machines — one per governed entity type. Every machine has the framework's procedures, `requestTimer` and `cancelTimer`, without naming them, as every Smithy model includes its prelude. The precedence chain is framework → domain → machine: each level can override definitions from the level above using the same id. A role check is written as `actors:` on a guard.

A file declaring `machines:` must declare `domain:`. The framework's own library, `platform-state-machine.yaml`, carries only `procedures:` and declares neither, since every domain inherits it. A document that still declares `extends:` is a validation error (`extends-removed`) rather than a file loaded without the guards it named: an engine treats a guard it cannot find as satisfied.

```
platform-state-machine.yaml          domain-state-machine.yaml
(the framework's, which every         ├── machines:
machine inherits)                     │   └── (one per governed entity type)
└── procedures: requestTimer, …       │
                                      │       ├── object:       entity type name
                                      │       ├── states:       valid lifecycle positions
                                      │       ├── initialState: state on creation
                                      │       ├── context:      named data bindings
                                      │       ├── actions:      actor/system-triggered state changes
                                      │       ├── on:           event subscriptions
                                      │       ├── emits:        events its resource sends
                                      │       ├── guards:       conditions scoped to this machine
                                      │       └── procedures:   step sequences scoped to this machine
                                      ├── guards:     conditions shared across all machines
                                      └── procedures: step sequences shared across all machines
```

**Machine** — a machine governs one entity type. It is the self-contained specification for that entity: what states it can be in, who can change it, what events it reacts to, and what logic runs in response. A file can contain more than one machine — for example, `intake-state-machine.yaml` contains machines for both `Application` and `Verification`, because both are governed by the intake domain.

**States** — the named positions an entity can occupy in its lifecycle (`draft`, `submitted`, `under_review`, `closed`). Each state declares whether the processing clock (`slaClock`) is running or stopped. An entity is always in exactly one state. States represent meaningful distinctions in the entity's lifecycle — the difference between `submitted` (awaiting caseworker pickup) and `under_review` (actively being reviewed) determines whether the SLA clock is ticking and who can act on the entity.

**Guards** — named boolean conditions that control access to transitions. Each guard has a `condition:` expression and an id that can be referenced by name in transition definitions. Guards centralize access control logic — rather than repeating `"caseworker" in caller.roles` in every transition that requires a caseworker, a guard named `callerIsCaseworker` is declared once and referenced everywhere it applies.

**Events** — the machine's subscriptions to named domain events. When an event arrives with a matching `type:`, the machine runs the associated steps. Object creation, field changes, and timer callbacks all arrive as events — see [Decision 4](../decisions/behavioral-contract-dsl-0004-fully-event-driven-model.md). Event subscriptions can load additional context (e.g., look up the application referenced in the event payload) before running their steps.

**Actions** — actor- or system-triggered state changes. Each action is an operation a caller can explicitly request — it becomes a `POST /{domain}/{resource}/{id}/{actionId}` endpoint. An action declares a human-readable `description:` for the generated endpoint, an optional `schema:` with a `request:` schema for the POST body, who can call it (`guards:`), what state the entity must currently be in (`from:`), what state it moves to (`to:`), and what steps run. Actions without a `to:` are in-place operations that don't change the entity's state. Request body fields are available in steps as `$request.fieldName`.

An action answers with the record as its steps leave it. One that answers with something else says what, in `response:`: the `schema` the endpoint's 200 response declares, and the `payload` that fills it — value expressions, as a call's `requestBody.payload` takes, read after the steps run. This one, an illustration, answers with what its call to an adapter bound, leaving out the adapter's `metadata`:

```yaml
- id: estimate
  steps:
    - call: { operationId: estimateBenefit, requestBody: { payload: { householdSize: $object.householdSize } } }
      bind: $estimate
  response:
    schema: { $ref: "#/$defs/Estimate" }
    payload:
      amount: $estimate.amount
      period: $estimate.period
```

The two go together, so a schema can't promise what nothing gives: `schema.response`, which declared a response no action produced, is deprecated, and validation warns where it remains.

**Procedures** — named step sequences that can be called from events, transitions, or other procedures via `call:`. Procedures keep complex logic from being duplicated across multiple call sites. A procedure inherits all context already in scope at the call site; parameterized procedures accept additional arguments via `with:`, referenced as `$params.name` inside the procedure.

**Context** — named data bindings that load related records from other API resources and make them available as named variables. Each binding is `name: { from: resource-path, where: { field: value } }`. Context can be declared at any scope — machine, event, transition, or procedure — wherever the data is needed. See the [Context section](#context) below.

### SLA type files (`*-sla-types.yaml`)

Named SLA definitions that specify when the processing clock starts, pauses, and what the deadline is. Pause and resume conditions are boolean expressions evaluated against the object state. SLA types are referenced from state machine states and can be customized via overlay.

### Metrics files (`*-metrics.yaml`)

Named metric definitions with filter predicates and aggregation expressions. Used for operational reporting — queue depth, processing time distributions, SLA compliance rates. A metric lists its `dimensions`, the fields a caller can filter and group it by ([Metric](platform.md#metric)). The platform's metrics API serves every domain's metrics by domain and id.

## The three layers

The DSL consists of three conceptually distinct layers. No single external standard covers all three. See [Decision 2](../decisions/behavioral-contract-dsl-0002-evaluating-standards-as-alternatives-to-the-custom-dsl.md) for why.

### Domain lifecycle layer

Declares what domain objects are, what states they can be in, and who can act on them. This is the `machines:`, `states:`, `actions:`, and `guards:` sections. The vocabulary is aligned with statechart concepts (SCXML, XState): named states, guarded transitions, and initial state declarations.

### Execution layer

Declares what happens when events fire: which events a machine subscribes to, what procedures run in response, and what steps those procedures execute. This is the `on:`, `emits:` and `procedures:` sections.

### Expression layer

A single expression language — CEL (Common Expression Language) — used throughout all three artifact types: guard conditions, step conditions, SLA pause/resume conditions, and metric filter predicates. See [Decision 1](../decisions/behavioral-contract-dsl-0001-cel-as-the-expression-language.md).

## Expressions

Condition expressions appear in guards, `if:` and `match:` steps, SLA pause/resume conditions, and metric filter predicates. Each reads the record through a variable, as CEL's hosts do (Kubernetes reads `object`): a guard, a step and an SLA condition read the record as `object`; a metric filter, a composition filter and a `where:` read each record they count, return or search as `item`. Common patterns:

| Pattern | Example |
|---|---|
| Field equality | `object.status == "submitted"` |
| List membership | `"snap" in object.programs` |
| List size | `object.programs.size() == 1` |
| Null check | `object.field != null` |
| Field present | `has(object.field)` — reading a field the record doesn't have is an error, which a condition counts as no match |
| Logical and / or | `a && b` / `a \|\| b` |
| Negation | `!condition` |
| Any in list satisfies | `object.programs.exists(p, p == "snap")` |
| All in list satisfy | `object.programs.all(p, p != null)` |

Guards are named conditions declared in a `guards:` section and referenced by name from actions:

```yaml
guards:
  - id: callerIsCaseworker
    condition: '"caseworker" in caller.roles'
  - id: taskIsUnassigned
    condition: object.assignedToId == null
```

## Condition and branching syntax

Conditional logic lives at the step layer — `if` and `match` are step types, composable with any other step in a step list.

### if step

```yaml
- if: '"snap" in object.programs'
  then:
    - call: createSnapVerifications
  else:
    - call: skipSnapVerifications
```

`else:` is optional. `if` steps compose naturally — they can appear at any position in a step list and can be nested.

### match step

```yaml
- match: object.category
  when:
    identity:
      - call: initiateIdentityCheck
    income:
      - call: initiateIncomeChecks
    immigration:
      - call: initiateImmigrationCheck
```

`when:` keys are the matched values. Each branch is a step list. `match` steps can appear anywhere in a step list alongside `if` and other step types.

## Function model

Procedures are invoked by name (string form). HTTP operations use the object form with the HTTP method as the key.

```yaml
# Named procedure call — with optional parameters
- call: createProgramVerifications
  with: {program: snap, memberCategories: [income, identity]}

# HTTP call — inline form
- call: {POST: intake/applications/$application.id/open}
- call: {POST: data-exchange/service-calls, requestBody: {payload: {serviceId: $params.serviceId}}}
```

When a procedure declares `parameters:`, callers pass values via `with:`. Inside the procedure, parameters are referenced as `$params.name`.

An HTTP call by method and path is the machine's own direct write. A create or
an update skips the API's checks — the create or update schema, the checks on
a call a record carries, the operation's guards, refusing a duplicate — and is
checked only against the resource's full schema. A call to another record's
action runs as the system: it skips only role matching, and the action's
`from`, conditions and request schema still apply. The calls are made once
the action or reaction has saved its record, so an action called on that
record reads it as it was left. A call that fails — an action that refuses,
a path no API declares, a write the schema refuses — fails the action: it
answers with the call's status. In a reaction to an event, the reaction fails
the same way, and the mock logs the call and why.

An action or a reaction, and the calls it makes to its own domain, are one
transaction, as they would be in a service that owns the domain: when it
fails, every record of the domain it and its calls changed is put back, and
none of their events is sent. Its events are sent only once it succeeds, as
a [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
sends them. A call to another domain is a call to another service, which
can't be rolled back: it's done once it succeeds, and its events go out. When
a later failure has to undo it, handle the failure with `catch` and call what
undoes it, as a [saga](https://microservices.io/patterns/data/saga.html) does.
A call to an operation, by its `operationId` (below), is the validated path.

Use a call by path only for the machine's own domain's records. It skips the
route table as well, so [routing](../../../blueprint-mock-server/docs/mock-server.md#routing-to-a-real-service)
never sees it: when the domain is routed elsewhere its reactions are too, so
its own writes stay right, but another domain's records may live in a real
service. Call another domain by `operationId`; validation warns about a call
by path into another domain.

### Calling an operation

An action, a procedure, or a machine's reaction to an event can also call an
operation by its `operationId`, in the `OperationCall`
shape (the framework's `defs/operations.yaml`) an Arazzo step names one with, or take a
call held in data — a suggestion's, say — with a value expression:

```yaml
- call:
    operationId: updateApplicationMember
    parameters:
      - {name: applicationId, in: path, value: $object.applicationId}
      - {name: memberId, in: path, value: $member.id}
    requestBody: {payload: {firstName: $request.firstName}}
  runAs: caller
  catch:
    to: refused
    do:
      - set: {field: reason, value: $error.message}

- call: $request.call       # a call held in data
  runAs: caller
```

A call to an operation is made where it stands: a step after it runs after it.

An `operationId` is unique in the contract set, so a call names its operation by
the id alone: `operationId: updateApplicationMember`. Validation reports an id
two documents declare (`duplicate-operation-id`), naming both; one in another
package can be renamed with an overlay.

`runAs` says who the call is made as. Either way, the call goes through the API,
so the operation's validation, the checks on a call a record carries, its
guards' conditions and refusing a duplicate all apply. `system`, the default,
makes it as the system: it skips only role matching — who a guard's `actors`
allow — and its events name the system as who acted (`authid: system`,
`authtype: system`), their `causationid` linking them to the event of what
caused the call. `caller` makes it as whoever triggered the action — in a
reaction to an event, the system — under their roles, as making it by hand
would be. Salesforce Flow's run context and ServiceNow's Run As make the same
choice explicit. Only the mock's own call is the system: a client sending
`X-Caller-Roles: system` is a caller with a role named `system`.

`catch` says what happens when the call fails: its `do:` steps run instead of
the action's, which are discarded, with what their calls changed in the
domain put back, the failure readable as `$error` — its HTTP
`status` alongside the shared Error shape's `code`, `message` and `details` —
and the action ends in `to` rather than its transition's. `as` names the
failure something else: `as: refusal` makes it `$refusal`. The action answers
with the call's failure, the record as it now is in `details`. With no `catch`,
a failed call fails the action, and nothing it did in its domain is saved.

`catch` borrows from two sources. The [Amazon States
Language](https://states-language.net/spec.html) puts a `Catch` on the task
itself, with no `try` around it; `as` and `do`, and `error` as the name when
`as` gives none, are [Serverless
Workflow](https://github.com/serverlessworkflow/specification/blob/main/dsl-reference.md)'s
catch. `to` is the DSL's own, as in a transition: the States Language's `Next`
names the next step of a workflow, where `to` names the state the record ends
in. It isn't named `onFailure`, which Arazzo — the scenarios' format — uses for
retrying or leaving a step.

In a reaction to an event, `catch` works the same way: `to` replaces the
reaction's transition, and with no `catch` nothing the reaction did in its
domain is saved.
In a procedure, it ends the procedure: what its steps did is undone and `do:`
runs instead; a procedure has no transition, so `to` doesn't apply. A failure
no `catch` handles fails the action that called the procedure. A
failure ends only the procedure it happens in, so a call that may fail for one
item of many — a suggestion already proposed — goes in a procedure called for
each, from inside the `forEach`:

```yaml
- forEach: {in: $flagged, as: id}
  do:
    - call: proposeSuggestion
      with: {id: $id}            # read where the call stands: this item's id
```

`bind` keeps what the call answered for the steps after it: the whole body as
one variable, or fields of it as variables of their own. An interview reads the
household this way before evaluating its flags:

```yaml
- call:
    operationId: getInterviewFlagsInputs
    parameters:
      - {name: applicationId, in: path, value: $object.applicationId}
  bind: $inputs
- evaluate: interviewFlags
  inputs:
    current: {incomes: $inputs.incomes}    # an input built from what was read
    verified: $inputs.verified
```

Only a call to an operation reports a failure or answers. Validation refuses
`catch` or `bind` on a call by method and path, or on a call to a
procedure, where it would never run.

The events a call causes name, as their `causationid`, the action's first event
— or, in a reaction, the event reacted to.

### fail step

`fail` stops an action or a reaction with an error, when something is wrong
that a guard can't see up front, such as an event whose data disagrees with
the record it's about. It carries an HTTP `status` and the shared Error
shape's `code` and `message`. An action answers with that error; a reaction
fails and the mock logs why. Either way, nothing it did is saved, as when a
call fails. Test what's wrong with `if:` first:

```yaml
- if: this.data.transcriptId != session.transcriptId
  then:
    - fail: {status: 409, code: CONFLICT, message: "The line names a transcript that isn't its session's."}
```

`fail` is the [Amazon States Language](https://states-language.net/spec.html)'s
`Fail`, which `catch` also comes from. A failed guard in a reaction skips it
quietly, since a reaction's guard says which events it's for; `fail` says that
an event it's for is wrong. It isn't named `raise`, which in SCXML and XState
sends an event.

### Context

`context:` declares named data bindings — each binding fetches a related record and makes it available as `$name` or `$name.field` in steps. Context can be declared at any scope where it makes sense:

| Scope | When to use |
|---|---|
| Machine | Stable configuration shared by all events, transitions, and procedures in the machine — e.g. named queues, service records. Resolved once per machine invocation. |
| Event subscription | Data specific to the event being handled — e.g. the task or application referenced in the event payload. Resolved fresh on each event. |
| Transition | Data specific to that transition — e.g. a related record needed only for that operation. |
| Procedure | Optional additions for a specific procedure when the caller's scope doesn't already provide them. Most procedures need no local context — they inherit everything already in scope. |

Inner scope wins when the same alias appears at multiple levels. A binding may reference any alias already resolved above it in the same block or from any outer scope level.

```yaml
# Compact single-line form used throughout
context:
  - fdshSsaService: {from: data-exchange/services, where: {serviceType: fdsh_ssa}}
  - task: {from: workflow/tasks, where: {id: $this.subject}}
```

## Event model

A machine reacts to events in its `on:` section, and declares the events its resource sends in `emits:`. The names follow XState's: `on` for what a machine receives, `emit` for what it sends.

Reactions are named event subscriptions. Object creation, field changes, and timer callbacks use the same event subscription model as cross-domain events.

```yaml
on:
  - type: intake.application.submitted
    steps:
      - call: createProgramVerifications
  - type: workflow.task.claimed
    context:
      - task: {from: workflow/tasks, where: {id: $this.subject}}
    steps:
      - call: openApplication
```

All events are CloudEvents. The `type:` field is the CloudEvents `type` attribute.

Every event is named `{domain}.{resource}.{event}`: the domain as declared, the resource as its schema is named in snake_case, and the event's own name. A resource's created, updated and deleted events need no declaring. Every other event a resource sends is declared once in its machine's `emits:`, with the shape of its data, and a step sends it by that name:

```yaml
emits:
  - id: claimed
    description: Records the claim and who claimed the task.
    schema:
      type: object
      required: [assignedToId]
      properties:
        assignedToId: {type: string, format: uuid}
actions:
  - id: claim
    steps:
      - emit: {event: claimed, data: {assignedToId: $caller.id}}   # workflow.task.claimed
```

An event is always named for the resource that sends it. A step with no data to send writes just `emit: claimed`.

## Timer design

Time-based callbacks follow the same event subscription model as all other events. See [Decision 5](../decisions/behavioral-contract-dsl-0005-timer-as-event.md).

### Requesting and cancelling a timer

A step requests a timer by emitting `platform.timer.requested`, and cancels it by emitting `platform.timer.cancelled` with the same `timerId`. The framework provides both events to every contract set:

```yaml
- emit:
    type: platform.timer.requested
    data:
      timerId: "intake.snap_deadline.{$object.id}"
      fireAfter: P30D   # ISO 8601 duration; use fireAt + fireOffset for deadline-relative
      calendarType: calendar   # or: business
      callback: {event: intake.application.snap_deadline, data: {}}
- emit:
    type: platform.timer.cancelled
    data: {timerId: "intake.snap_deadline.{$object.id}"}
```

The safety-net contracts also offer two shared procedures, `requestTimer` and `cancelTimer`, that emit these events; their state machines call them with `call: requestTimer` and `with:` the same fields. See [Timers](timers.md#shared-procedures).

`fireAfter` accepts an ISO 8601 duration (`P30D` = 30 days, `PT72H` = 72 hours). Use `fireAt` with an ISO 8601 timestamp when the deadline is stored on the object; combine with `fireOffset` (e.g. `"-PT48H"`) to fire before it. See [Timers](timers.md) for the full event contract.

To store a deadline on the object, set it to a time from now: `$now`, then `+` or `-` and an ISO 8601 duration, as a timer's `fireAfter` is written — `$now+P1D` is a day from now, `$now-PT30M` half an hour ago. `M` is months before the `T` and minutes after it: `$now+P1M` is a month away, `$now+PT1M` a minute. A suggestion's default expiry is set this way and read back by its timer, so an overlay changes the default by replacing one value:

```yaml
- if: '!has(object.expiresAt)'
  then:
    - set: {field: expiresAt, value: $now+P1D}
- emit:
    type: platform.timer.requested
    data:
      timerId: "decision-support.suggestion_expiry.{$object.id}"
      fireAt: $object.expiresAt
      callback: {event: decision-support.suggestion.suggestion_expiry, data: {}}
```

### Receiving the callback

Each timer type is a named domain event. The machine subscribes to it directly, the same way it subscribes to any other event:

```yaml
timers:
  - id: snap_deadline
    description: 30-calendar-day SNAP processing deadline

on:
  - type: intake.application.snap_deadline
    steps:
      - call: {POST: intake/applications/$this.subject/auto-deny, requestBody: {payload: {reason: snap_deadline_exceeded}}}
```

The `timers:` section declares the timer types the machine uses. The event is named like every other event the resource sends, `{domain}.{resource}.{id}` — `intake.application.snap_deadline` for a timer with id `snap_deadline` declared on the `intake` domain's `Application` machine. The timer service fires the callback event exactly as specified in the original request; no dispatch on a `timerType` field is needed.

The timer service is a separate contract boundary — see [Timers](timers.md) for the full event contract, timer ID conventions, and implementation guidance. Because timers are events, timer behavior is testable via the same event stub mechanism used for all other events.

## Domain-owned HTTP endpoints

Each transition defined in a state machine is a domain-owned HTTP endpoint. The state machine is the authoritative source for what endpoints a domain exposes — the OpenAPI spec for that domain is generated from it. This means the behavioral contract DSL, not the OpenAPI spec directly, is what adapter implementers and the mock server use to understand what endpoints must exist and what they do.

The endpoint URL follows a predictable pattern derived from the domain and transition `id`:

```
POST /{domain}/{resource}/{id}/{transitionId}
```

For example, the `submit` transition on `Application` in `intake-state-machine.yaml` generates:

```
POST /intake/applications/{applicationId}/submit
```

Transition IDs use kebab-case verbs (`complete-review`, `mark-inconclusive`). This naming is what ties the behavioral contract (what the transition does, who can call it, what state it produces) to the HTTP surface (the generated OpenAPI path). Adapter implementers must implement every transition defined in their domain's state machine. The mock server generates routes from the same definitions. See [Build and Release](build-and-release.md) for how generation works.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [CEL as the expression language](../decisions/behavioral-contract-dsl-0001-cel-as-the-expression-language.md) | CEL replaces JSON Logic across the full behavioral contract surface. Supersedes Decision 26 in the Workflow Design Reference. |
| 2 | [Standards evaluation](../decisions/behavioral-contract-dsl-0002-evaluating-standards-as-alternatives-to-the-custom-dsl.md) | CNCF Serverless Workflow, BPMN 2.0, and CMMN were evaluated as alternatives. No standard covers all three DSL layers; the custom DSL is retained with vocabulary aligned to recognized concepts. |
| 3 | [Internal consistency](../decisions/behavioral-contract-dsl-0003-internal-consistency.md) | `if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions. Removes parallel condition syntaxes within the execution layer. |
| 4 | [Fully event-driven model](../decisions/behavioral-contract-dsl-0004-fully-event-driven-model.md) | `onCreate:`, `onUpdate:`, and `onTimer:` are removed. All machine reactions — including creation, field changes, and timer callbacks — are expressed as named event subscriptions. |
| 5 | [Timer-as-event](../decisions/behavioral-contract-dsl-0005-timer-as-event.md) | Timers are requested and delivered as events. Predictable timer IDs are required. The timer service contract defines the event boundary. |
| 6 | [Named RPC transitions, not PATCH](../decisions/behavioral-contract-dsl-0006-named-rpc-transitions-not-patch.md) | Each transition is a named endpoint; PATCH is reserved for field updates — named triggers map to audit events and can carry action-specific request bodies |
| 7 | [Effects declared in state machine YAML](../decisions/behavioral-contract-dsl-0007-effects-declared-in-state-machine-yaml.md) | The contract is the specification — behavior is inspectable without reading code |
| 8 | [Reactive cross-domain coordination via event subscriptions](../decisions/behavioral-contract-dsl-0008-reactive-cross-domain-coordination-via-event-subscriptions.md) | Each domain handles its own reactions; the publishing domain has no knowledge of downstream behavior |

---

## References

- [Google CEL specification](https://github.com/google/cel-spec)
- [CNCF Serverless Workflow specification](https://serverlessworkflow.io/)
- [OMG BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)
- [OMG CMMN 1.1](https://www.omg.org/spec/CMMN/)
- [W3C SCXML](https://www.w3.org/TR/scxml/)
- [ISO 8601 Duration format](https://en.wikipedia.org/wiki/ISO_8601#Durations)
- [Workflow Domain](../../../safety-net-contracts/docs/workflow-architecture.md)
- [Build and Release](build-and-release.md)
- [Inter-Domain Communication](inter-domain-communication.md)
