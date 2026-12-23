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

**Events** — the machine's subscriptions to named domain events. When an event arrives with a matching `type:`, the machine runs the associated steps. Object creation, field changes, and timer callbacks all arrive as events — see [Decision 4](#decision-4-fully-event-driven-model). Event subscriptions can load additional context (e.g., look up the application referenced in the event payload) before running their steps.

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

The DSL consists of three conceptually distinct layers. No single external standard covers all three. See [Decision 2](#decision-2-evaluating-standards-as-alternatives-to-the-custom-dsl) for why.

### Domain lifecycle layer

Declares what domain objects are, what states they can be in, and who can act on them. This is the `machines:`, `states:`, `actions:`, and `guards:` sections. The vocabulary is aligned with statechart concepts (SCXML, XState): named states, guarded transitions, and initial state declarations.

### Execution layer

Declares what happens when events fire: which events a machine subscribes to, what procedures run in response, and what steps those procedures execute. This is the `on:`, `emits:` and `procedures:` sections.

### Expression layer

A single expression language — CEL (Common Expression Language) — used throughout all three artifact types: guard conditions, step conditions, SLA pause/resume conditions, and metric filter predicates. See [Decision 1](#decision-1-cel-as-the-expression-language).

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

Time-based callbacks follow the same event subscription model as all other events. See [Decision 5](#decision-5-timer-as-event).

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
| 1 | [CEL as the expression language](#decision-1-cel-as-the-expression-language) | CEL replaces JSON Logic across the full behavioral contract surface. Supersedes Decision 26 in the Workflow Design Reference. |
| 2 | [Standards evaluation](#decision-2-evaluating-standards-as-alternatives-to-the-custom-dsl) | CNCF Serverless Workflow, BPMN 2.0, and CMMN were evaluated as alternatives. No standard covers all three DSL layers; the custom DSL is retained with vocabulary aligned to recognized concepts. |
| 3 | [Internal consistency](#decision-3-internal-consistency) | `if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions. Removes parallel condition syntaxes within the execution layer. |
| 4 | [Fully event-driven model](#decision-4-fully-event-driven-model) | `onCreate:`, `onUpdate:`, and `onTimer:` are removed. All machine reactions — including creation, field changes, and timer callbacks — are expressed as named event subscriptions. |
| 5 | [Timer-as-event](#decision-5-timer-as-event) | Timers are requested and delivered as events. Predictable timer IDs are required. The timer service contract defines the event boundary. |
| 6 | [Named RPC transitions, not PATCH](#decision-6-named-rpc-transitions-not-patch) | Each transition is a named endpoint; PATCH is reserved for field updates — named triggers map to audit events and can carry action-specific request bodies |
| 7 | [Effects declared in state machine YAML](#decision-7-effects-declared-in-state-machine-yaml) | The contract is the specification — behavior is inspectable without reading code |
| 8 | [Reactive cross-domain coordination via event subscriptions](#decision-8-reactive-cross-domain-coordination-via-event-subscriptions) | Each domain handles its own reactions; the publishing domain has no knowledge of downstream behavior |

---

### Decision 1: CEL as the expression language

**Status:** Decided: D

**What's being decided:** Which expression language replaces JSON Logic across the full behavioral contract surface — guards, procedure conditions, step conditions, SLA conditions, and metric filters — now that the DSL spans multiple domains and includes procedure and step conditions that benefit from a more readable syntax.

**Background:** JSON Logic was chosen in Decision 26 in the Workflow Design Reference for consistency across guards, SLA conditions, and metric filters. That decision did not evaluate CEL. As the blueprint grew to multiple domains and the state machine DSL expanded to include procedure and step conditions, the verbose object syntax of JSON Logic (`{"==": [{"var": "object.status"}, "submitted"]}`) became a readability and authoring concern — particularly for the human-readable condition strings that caseworkers and policy staff write when extending the DSL via overlay.

**Considerations:**
- JSON Logic (~1.24M weekly npm downloads) is an open spec not tied to any library or runtime. But its nested object syntax is designed for machine generation, not human authoring. A simple equality check requires three nested keys.
- FEEL (OMG/DMN standard, used in Camunda/Zeebe and IBM ODM) has excellent date arithmetic (`duration("P30D")`) and is the language policy analysts use in Camunda decision tables. It is positioned as business-analyst-friendly. However, `=` not `==` for equality is a persistent footgun for anyone from a C-family background — every developer will write `==` first and get silent failures. The main implementations are Java-based with limited JavaScript support.
- JSONata (~1M weekly npm downloads, adopted by AWS Step Functions in November 2024) excels at JSON transformation and data reshaping. For boolean condition use cases, it offers no advantage: it also uses `=` not `==`, date arithmetic requires millisecond math (`$toMillis($now()) - $toMillis(submittedAt) <= 2592000000`), and the transformation power is irrelevant to the blueprint's condition-only use cases.
- CEL (Google standard, used in Kubernetes admission policies, Firebase security rules, OpenFGA, Envoy, and Kyverno) uses familiar `==` syntax, handles list membership (`"snap" in programs`), list size (`programs.size()`), and quantifiers (`programs.exists(p, p == "snap")`). A JavaScript implementation is available. It was not evaluated in Decision 26.

**Options:**
- **(A)** Keep JSON Logic — consistent with prior decision, but verbose for human authoring; the original rationale (consistency across the contract surface) applies equally to any alternative adopted uniformly
- **(B)** FEEL — DMN standard, excellent date arithmetic, but `=`/`==` footgun and Java ecosystem dependency
- **(C)** JSONata — popular and AWS-backed, but same `=`/`==` footgun, poor date arithmetic, transformation power adds no value for condition use cases
- **(D) ✓** CEL — familiar developer syntax, widely used in cloud-native tooling, no footguns, YAML-native, not evaluated in the original decision

**Decision:** CEL (D). The original argument for JSON Logic — consistency across the contract surface — applies equally to any language adopted uniformly. Among the evaluated alternatives, CEL is the only one with familiar `==` syntax, no ecosystem lock-in, and a YAML-native string format readable without tooling. FEEL's date arithmetic is the strongest argument against CEL, but ISO 8601 duration strings cover the SLA use cases without FEEL's syntax, and the `=`/`==` footgun is too significant for a surface authored by developers.

---

### Decision 2: Evaluating standards as alternatives to the custom DSL

**Status:** Decided: D

**What's being decided:** Whether to replace the custom behavioral contract DSL with an established standard, and if so which one — motivated by the concern that states adopting the blueprint must learn a novel vocabulary not grounded in any published standard.

**Background:** The DSL covers three conceptually distinct layers: domain lifecycle (states/operations/guards), execution model (triggers/procedures/steps), and expression language. No single standard covers all three, which means any standard adoption is partial.

**Considerations:**

*CNCF Serverless Workflow* (1.x) covers the execution model well: its tasks (`call`, `emit`, `listen`, `for`, `switch`, `set`, `try`, `wait`) map directly to triggers/procedures/steps, and CloudEvents integration is built in. Functions can be defined once and reused across workflows through catalogs. However, it has no concept of domain object lifecycle states — its statuses (`running`, `waiting`, `completed`, …) describe a workflow run, not persistent domain object statuses like `draft` or `submitted`. Its authentication covers the calls a workflow makes, not who may act on a record (guards, actors). The default expression language is jq, which has complex syntax. The project is at CNCF Sandbox level (the least mature CNCF tier) with limited production adoption. Adopting it for procedures while keeping a custom lifecycle layer would produce a hybrid with two formats in every state machine file — more complex, not less. The DSL borrows its names and shapes instead (see `packages/blueprint-core/docs/conventions/standards.md`).

*BPMN 2.0* is the dominant process standard, supported natively by Camunda, Activiti, jBPM, IBM BPM, and Zeebe. States using those engines could import BPMN and execute it directly. However, BPMN is XML-only with no YAML representation. Domain lifecycle states require mapping to implicit token positions in a process flow rather than explicit named object statuses. Authorization is not modeled natively. Equivalent logic is 3–4× more verbose than the current DSL.

*CMMN (Case Management Model and Notation)*, an OMG standard alongside BPMN, is specifically designed for knowledge-intensive case work. It defines stages (lifecycle phases), sentries (entry/exit conditions that function like guards), and case file items (domain objects) — the closest conceptual fit of any evaluated standard. However, CMMN is XML-only, is less widely adopted than BPMN, and its sentry model covers stage entry/exit conditions but not actor-based authorization. Primarily implemented in Camunda and IBM BPM.

*YAML-format BPMN:* No official YAML serialization of BPMN 2.0 exists. A custom YAML-to-BPMN transpiler would keep YAML readability and produce importable BPMN XML, but the lifecycle layer would still require custom vocabulary — and maintaining the transpiler is comparable in scope to maintaining the DSL schema.

**Options:**
- **(A)** Adopt CNCF Serverless Workflow for execution layer — stops maintaining execution model spec, but lifecycle layer remains custom, no guard model, jq expressions
- **(B)** Adopt BPMN 2.0 — states using Camunda/Activiti could execute directly, but XML-only, lifecycle states are implicit in token position, no auth model
- **(C)** Adopt CMMN — closest domain model fit, but XML-only, limited adoption, no auth model
- **(D) ✓** Retain custom DSL, document alignment to recognized standards

**Decision:** Retain the custom DSL (D). The domain lifecycle layer has no standard equivalent — every major vendor (Salesforce, ServiceNow, IBM Cúram, Pega) treats domain lifecycle configuration as proprietary. Any standard adoption leaves the lifecycle layer custom regardless, producing a hybrid. The execution layer vocabulary (events, procedures, invoke, emit, forEach) is already aligned with CNCF concepts; this document makes that alignment explicit. The expression layer uses CEL (Decision 1). The concern driving the evaluation — that state developers must learn a novel vocabulary — is addressed by explicitly documenting how each DSL layer maps to recognized standards and concepts.

---

### Decision 3: Internal consistency

**Status:** Decided: B

**What's being decided:** How to eliminate parallel constructs that express the same concept in different syntax across the DSL — conditions, invocations, and event triggers.

**Background:** As the DSL grew, parallel constructs accumulated:
- Procedure-level `when:` and step-level `when:` served the same conditional role at different scopes
- `switch:`/`cases:` was a separate dispatch construct at the procedure level
- `invoke:` and `call:` both invoked callable things but for different call targets (HTTP vs procedure)
- Guards used a field/operator/value format; procedure and step conditions used JSON Logic's object syntax — two different formats for the same concept of conditional evaluation
- `onTimer:` was a special-cased trigger type alongside event-based triggers

**Considerations:**
- When two constructs express the same concept, an author must learn both and choose between them. Making `if` and `match` step types unifies all conditional logic at the step layer — the scope (procedure-level or step-level) does not require a different syntax.
- `call:` and `invoke:` are semantically identical: invoke a callable thing, pass arguments. The distinction between HTTP operations and procedures is an implementation detail that should not be visible at the call site.
- Guards in field/operator/value format evaluate the same objects as CEL conditions. The different format exists for historical reasons, not design reasons. Named CEL conditions are more expressive and consistent with the rest of the expression layer.
- `onCreate:`, `onUpdate:`, and `onTimer:` as special-cased trigger types are addressed by Decision 4.

**Options:**
- **(A)** Keep parallel constructs for backward compatibility during transition
- **(B) ✓** Unify: `if`/`match`/`when` as step types, `call:` for all invocations, guards as CEL conditions

**Decision:** Unify (B). Concrete changes:
- `if` and `match`/`when` are step types. Procedure-level `when:` and `switch:`/`cases:` are removed; the equivalent is expressed as the first step(s) in the procedure's step list.
- Guards are named CEL conditions. The field/operator/value format is removed.
- `call:` is the single invocation step type. `invoke:` is removed; HTTP operations and procedures are both callable by name.

Removal of special-cased trigger types (`onCreate:`, `onUpdate:`, `onTimer:`) is a separate decision. See [Decision 4](#decision-4-fully-event-driven-model).

---

### Decision 4: Fully event-driven model

**Status:** Decided: B

**What's being decided:** Whether all machine reactions — object creation, field changes, and timer callbacks — should be expressed as named event subscriptions, eliminating the special-cased `onCreate:`, `onUpdate:`, and `onTimer:` trigger types.

**Background:** The original DSL had three distinct trigger categories alongside the `events:` section: `onCreate:` for creation-time side effects, `onUpdate:` for field-change reactions, and `onTimer:` for time-based transitions. These were framework-special-cased hooks, not events. The `events:` section handled cross-domain event subscriptions separately. As the blueprint grew to multiple domains, this split model meant the execution layer had two parallel mechanisms for "something happened, run these steps" — the `triggers:` block for internal lifecycle events and the `events:` block for cross-domain events.

**Considerations:**
- Creation, field changes, and timer callbacks are all "something happened" signals. They differ only in their source. Treating them differently at the DSL level requires authors to learn two parallel models.
- In an event-driven system, internal lifecycle events (task created, task updated) are domain events like any other. Emitting `workflow.task.created` when a task is created, then subscribing to it in the same machine, is consistent with how cross-domain events already work — and it means the creation side effects are traceable in the event log.
- Temporal, AWS Step Functions, and Azure Durable Functions all use event subscriptions rather than framework hooks for lifecycle reactions. Treating `onCreate:` as an implicit framework hook has no industry equivalent at the workflow engine level.
- The `onUpdate:` hook required the framework to track which fields changed. In the event-driven model, the domain emits `workflow.task.updated` with a list of changed fields, and the subscriber filters with a CEL condition — a pattern that composes with the standard event model rather than requiring a special field-watch mechanism.
- Eliminating `triggers:` entirely means every machine reaction — regardless of source — appears in the `events:` section. A reader sees the full reactive behavior of a machine in one place. See [Decision 5](#decision-5-timer-as-event) for the timer-specific consequence of this choice.

**Options:**
- **(A)** Keep `triggers:` as a separate block alongside `events:` — simpler to read for creation/update cases, but maintains two parallel models and hides lifecycle reactions from the event log
- **(B) ✓** Fully event-driven — `onCreate:`, `onUpdate:`, and `onTimer:` become named event subscriptions in `events:` (since renamed `on:`); all machine reactions visible in one place

**Decision:** Fully event-driven (B). The `triggers:` block is removed. `onCreate:` becomes a subscription to the domain's own creation event (e.g., `workflow.task.created`). `onUpdate:` becomes a subscription to the domain's update event (e.g., `workflow.task.updated`) with a CEL condition filtering on changed fields. `onTimer:` is replaced by the timer-as-event pattern (Decision 5).

---

### Decision 5: Timer-as-event

**Status:** Decided: B

**What's being decided:** How to handle time-based triggers without a special-cased `onTimer:` trigger type — keeping the event model internally consistent. This is a direct consequence of [Decision 4](#decision-4-fully-event-driven-model).

**Background:** Time-based triggers appear in SLA enforcement (SNAP 30-day processing deadline, Medicaid 45-day deadline, interview scheduling reminders). The previous `onTimer:` trigger type broke the event-driven model.

**Considerations:**
- The timer-as-event pattern — emit a scheduling request, receive a callback event when it fires — is used by Temporal, AWS Step Functions (wait states), and Azure Durable Functions. It is a well-established pattern in event-driven systems.
- Cancellation is expressible as a cancellation event, keeping the model event-driven throughout.
- The timer service is a contract boundary, not a blueprint-owned domain. States implement it using their infrastructure of choice, keeping the blueprint runtime-agnostic.

**Options:**
- **(A)** Keep `onTimer:` — simpler to read for common cases, but breaks event-driven consistency and is not cancellable without additional special-casing
- **(B) ✓** Timer-as-event — `platform.timer.requested` and a named callback event per timer type; timer service is a state-implemented contract boundary and pure relay

**Decision:** Timer-as-event (B). All triggers are events — timer callbacks follow the same subscription model as every other machine reaction. Each timer type is a named domain event declared in the state machine `timers:` section. Predictable timer IDs are a required convention. See [Timers](timers.md) for the full event contract and timer event naming.

---

### Decision 6: Named RPC transitions, not PATCH

**Status:** Decided: B

**What's being decided:** Whether state changes are triggered by named action endpoints or by PATCH requests on the governed resource.

**Considerations:**
- PATCH requires the server to infer intent from a diff — what changed and whether it was authorized. Named triggers make intent explicit.
- Named triggers map cleanly to audit events, can carry an action-specific request body (e.g., a cancellation reason), and can be independently guarded.

| | Blueprint | JSM | ServiceNow | Camunda | Pega |
|---|---|---|---|---|---|
| Trigger | Named RPC endpoint | Status transition button | State flow trigger | Sequence flow / signal | Named flow action |
| Precondition | Guards | Validator condition | Condition script | Gateway condition | Decision rule |
| Side effect | `set`, `emit`, `call`, `create` | Post-function | Business Rule | Execution Listener | Declare Expressions |

**Options:**
- **(A)** PATCH requests trigger state changes
- **(B) ✓** Each transition is a named RPC endpoint (`POST /{domain}/{resource}/{id}/{transitionId}`); PATCH is reserved for field updates

**Customization:** States add new named transitions via overlay.

---

### Decision 7: Effects declared in state machine YAML

**Status:** Decided: B

**What's being decided:** Whether transition side effects are declared in the state machine contract or implemented per-endpoint in code.

**Considerations:**
- Declaring effects in the contract makes behavior inspectable without reading code — a reviewer can understand what a transition does from the YAML alone.
- JSM and ServiceNow build audit records as a side effect of internal processing — the schema is implicit and not independently inspectable.

**Options:**
- **(A)** Implement side effects per-endpoint in code
- **(B) ✓** Declare effects in state machine YAML; the engine executes them; the contract is the specification

Step types: `set` (update fields), `emit` (fire a domain event), `call` (invoke a named procedure), `create` (write a new record), `if`/`match` (conditional branching).

**Customization:** States add effects to existing transitions via overlay.

---

### Decision 8: Reactive cross-domain coordination via event subscriptions

**Status:** Decided: B

**What's being decided:** When an event from one domain should trigger a state change in another domain, where does the coordination logic live?

**Considerations:**
- If a domain's state machine directly calls another domain's transitions, it becomes coupled to that domain's API and lifecycle. States that want to suppress or modify that behavior must modify the publishing domain's contracts — a poor overlay target.
- ServiceNow Business Rules, Salesforce Platform Events, Pega Event Strategies, and IBM Cúram lifecycle handoffs all use a reactive subscription model where each domain handles its own reactions.

**Options:**
- **(A)** Originating domain state machine directly calls downstream domain transitions (imperative push)
- **(B) ✓** Each domain declares event subscriptions in its own state machine; the originating domain emits events and has no knowledge of reactions (reactive subscription)

**Customization:** States override a domain's state machine to change conditions under which an event triggers a downstream transition, without touching the originating domain's contracts.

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
