---
description: "The YAML language for state machines, procedures, SLA conditions and metric filters."
---

# Behavioral Contract DSL

The behavioral contract DSL (domain-specific language) is the YAML language
for a domain's state machines, procedures, SLA (service-level agreement)
conditions, which say when a deadline's clock runs, and metric filters. This
page covers its
structure, its three layers, its expressions, conditions and branching, how
it calls procedures and operations, and how it reacts to events and timers.

## Overview

The DSL describes what a domain's records do over their lifetime: who can act
on them, and what happens in response. It adds to the OpenAPI documents. An
OpenAPI document defines the resources: their schemas, and the requests to
create, read, update, delete and list them. A state machine adds the
lifecycle: each of its actions becomes a `POST /{resources}/{id}/{actionId}`
request that the build adds to the API. Each machine attaches to the resource
in its domain named for its `object`, the item path whose GET returns that
schema, in whichever OpenAPI document declares it, so a domain's machines can
govern resources in more than one document. Together they form the domain's
API contract: the OpenAPI document describes the shape; the state machine
describes who can do what, when, and what happens as a result.

The DSL appears in three kinds of contract:

| Artifact | Purpose | Schema |
|---|---|---|
| `*-state-machine.yaml` | A resource's lifecycle: states, actions, event subscriptions, procedures and guards | [`state-machine-schema.yaml`](../../base-contracts/schemas/state-machine-schema.yaml) |
| `*-sla-types.yaml` | Deadlines: a duration, and the conditions that start, pause and complete it | [`sla-types-schema.yaml`](../../base-contracts/schemas/sla-types-schema.yaml) |
| `*-metrics.yaml` | Metric definitions: filters and aggregations | [`metrics-schema.yaml`](../../base-contracts/schemas/metrics-schema.yaml) |

These contracts say what every implementation of the domain must do, whether
it's built on a workflow product or written from scratch: the DSL is the
specification, not the runtime. The
[mock server](../../../blueprint-mock-server/docs/mock-server.md) is a
reference implementation for development and testing.

## Contract structure

The three kinds share the same expression syntax, step vocabulary and context
model.

### State machine files (`*-state-machine.yaml`)

A state machine file covers one domain and may contain several machines, one
per resource the domain governs. Every machine has the framework's
procedures, `requestTimer` and `cancelTimer`, without naming them. The
precedence chain is framework → domain
→ machine: each level can override a definition from the level above by using
the same id. A role check is written as `actors:` on a guard.

A file declaring `machines:` must declare `domain:`. The framework's own
library, `platform-state-machine.yaml`, has only `procedures:` and declares
neither, since every domain inherits it.

```
platform-state-machine.yaml          domain-state-machine.yaml
(the framework's, which every         ├── machines:
machine inherits)                     │   └── (one per governed resource)
└── procedures: requestTimer, …       │
                                      │       ├── object:       resource name
                                      │       ├── states:       valid lifecycle positions
                                      │       ├── initialState: state on creation
                                      │       ├── context:      named data bindings
                                      │       ├── actions:      actor- or system-triggered operations
                                      │       ├── on:           event subscriptions
                                      │       ├── emits:        events its resource sends
                                      │       ├── timers:       timer types it uses
                                      │       ├── guards:       conditions scoped to this machine
                                      │       └── procedures:   step sequences scoped to this machine
                                      ├── guards:     conditions shared across all machines
                                      └── procedures: step sequences shared across all machines
```

**Machine** — a machine governs one resource. It's the self-contained
specification for that resource: what states it can be in, who can change it,
what events it reacts to, and what runs in response. A file can contain more
than one machine: `orders-state-machine.yaml` could contain machines for both
`Order` and `Shipment`, because the orders domain governs both.

**States** — the named positions a record can occupy in its lifecycle
(`open`, `waiting_on_customer`, `resolved`). A record is always in exactly
one state, shown in its `status` field. A state is declared by its `id`
alone; what makes it meaningful is what refers to it: which actions may start
from it, which guards check it, and which SLA conditions read it, so that a
ticket `waiting_on_customer` pauses its response deadline.

**Guards** — what must hold before an action runs. An action's `guards:` is a
list of clauses; the caller passes if any clause passes. Each clause has
`actors:`, the roles allowed to act, and `conditions:`, named guards that must
all pass. A named guard has an id and a CEL `condition:`, and is declared once
and referred to by name everywhere it applies.

**Events** — the machine's subscriptions to named events, under `on:`. When
an event arrives with a matching `type:`, the machine runs its steps. Record
creation, field changes and timer callbacks all arrive as events: see
[Decision 4](../decisions/behavioral-contract-dsl-0004-fully-event-driven-model.md).
A subscription can load more context, such as the record the event names,
before running its steps.

**Actions** — operations a caller or the system asks for. Each becomes a
`POST /{resources}/{id}/{actionId}` request, served at the domain's address.
An action has a `description:`, used as the request's description; an
optional `schema:` with a `request:` schema for the POST body; who can take
it (`guards:`); and a `transition:`, `steps:`, or both. The transition says
what state the record must be in (`from:`) and what state it moves to
(`to:`); without `to:`, or without a transition, the action doesn't change
the state. Request body fields are available in steps as `$request.fieldName`.

An action answers with the record as its steps leave it. One that answers
with something else says what, in `response:`: the `schema` the request's 200
response declares, and the `payload` that fills it, value expressions as a
call's `requestBody.payload` takes, read after the steps run. This one answers
with what its call to an adapter bound, leaving out the adapter's `metadata`:

```yaml
- id: quote
  steps:
    - call: { operationId: quoteShipping, requestBody: { payload: { weight: $object.weight } } }
      bind: $quote
  response:
    schema: { $ref: "#/$defs/ShippingQuote" }
    payload:
      amount: $quote.amount
      currency: $quote.currency
```

**Procedures** — named step sequences called from events, actions or other
procedures with `call:`. They keep logic from being repeated at each place it
runs. A procedure inherits all context in scope where it's called;
parameterized procedures take more arguments with `with:`, read as
`$params.name` inside the procedure.

**Context** — named data bindings that load related records and make them
available as named variables. Each binding is
`name: { from: resource-path, where: { field: value } }`. Context can be
declared at any scope: machine, event, action or procedure. See
[Context](#context) below.

### SLA types

SLA types are declared in `*-sla-types.yaml` files.

Named deadlines for a domain's records. Each SLA type has a `duration` and an
optional `warningThresholdPercent`, and CEL conditions that read the record as
`object`:

- `autoAssignWhen`: when a record is created, assign it this SLA type. A
  client can also give a record SLA types when creating it; both apply.
- `startWhen`, `pauseWhen`, `resumeWhen`, `completedWhen`: when the clock
  starts, pauses, resumes and completes.
- `resetWhen`: complete the current cycle and start a new one.

```yaml
slaTypes:
  - id: first_response
    name: First response
    duration: {amount: 8, unit: hours}
    autoAssignWhen: object.priority == "high"
    pauseWhen: object.status == "waiting_on_customer"
    completedWhen: has(object.firstRespondedAt)
```

An overlay can change an SLA type, such as its duration, like any other
contract.

### Metrics files (`*-metrics.yaml`)

Named metric definitions with filters and aggregations, for operational
reporting, such as how many records are waiting, how long they take, and how
many meet their deadlines. A metric lists its `dimensions`, the fields a
caller can filter and group it by ([Metric](platform.md#metric)). The
platform's metrics API serves every domain's metrics by domain and id.

## The three layers

The DSL has three distinct layers. No single outside standard covers all
three; see [Decision 2](../decisions/behavioral-contract-dsl-0002-evaluating-standards-as-alternatives-to-the-custom-dsl.md).

### Domain lifecycle layer

What a domain's records are, what states they can be in, and who can act on
them: the `machines:`, `states:`, `actions:` and `guards:` sections. The
vocabulary follows statechart concepts (SCXML, XState): named states, guarded
transitions, and an initial state.

### Execution layer

What happens when something occurs: which events a machine subscribes to,
what it runs in response, and what steps those run. This is the `on:`,
`emits:` and `procedures:` sections.

### Expression layer

One expression language, CEL (Common Expression Language), across all three
kinds of contract: guard conditions, step conditions, SLA conditions and metric
filters. See [Decision 1](../decisions/behavioral-contract-dsl-0001-cel-as-the-expression-language.md).

## Expressions

Conditions appear in guards, `if:` and `match:` steps, SLA conditions and
metric filters. Each reads the record through a named variable: a guard, a step and an SLA condition read the
record as `object`; a metric filter, a composition filter and a `where:` read
each record they count, return or search as `item`. Common patterns:

| Pattern | Example |
|---|---|
| Field equality | `object.status == "open"` |
| List membership | `"billing" in object.tags` |
| List size | `object.tags.size() == 1` |
| Null check | `object.field != null` |
| Field present | `has(object.field)` — reading a field the record doesn't have is an error, which a condition counts as no match |
| Logical and / or | `a && b` / `a \|\| b` |
| Negation | `!condition` |
| Any in list satisfies | `object.tags.exists(t, t == "billing")` |
| All in list satisfy | `object.tags.all(t, t != "")` |

Named guards are declared in a `guards:` section and referred to by name from
an action's guard clauses, beside the roles allowed to take it:

```yaml
guards:
  - id: ticketIsUnassigned
    condition: object.assignedToId == null
  - id: hasResolution
    condition: has(object.resolution)

actions:
  - id: assign
    guards:
      - actors: [agent]
        conditions: [ticketIsUnassigned]
    steps:
      - set: {field: assignedToId, value: $caller.id}
```

A failed `actors` check answers `403`, and a failed condition `409`. The
framework's roles are `readonly`, `readwrite`, `admin` and `system`. A package
or set adds its own, such as `agent` here, to the framework's `RoleType` with
an overlay, kept with its contracts so it applies wherever they're used (see
[Contract Packages](../guides/contract-packages.md)):

```yaml
overlay: 1.0.0
info:
  title: Ticket roles
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/defs/enums.yaml
actions:
  - target: $.$defs.RoleType.enum
    description: Add the roles the tickets machine's guards name
    update: [agent]
```

## Value expressions

A step's values aren't CEL. Paths, body values, `set:` values, parameters
and a call's `with:` arguments are value expressions: a `$` name that's looked
up, or a literal.

```text
$ALIAS.field    a value from a context binding (e.g. $ticket.id); $ALIAS alone, the whole record
$caller.field   a field of the caller (e.g. $caller.id)
$this.field     a value from the current event or record envelope
$object.field   a value from the record being operated on
$request.field  a value from the request body
$params.field   an argument a procedure was called with (with:)
$now            the current time; $now+P1D is a day from now
literal         a string, number, boolean or null
```

`$now` takes `+` or `-` and an ISO 8601 duration; see
[Requesting and canceling a timer](#requesting-and-canceling-a-timer) for
an example. Context bindings, the `$ALIAS` names, are declared in
[Context](#context).

To build a string from several values, put expressions in braces, as
OpenAPI runtime expressions sit in strings:
`timerId: "tickets.{$params.timerType}.{$object.id}"`. Each `{$…}` is
looked up like a lone expression and the pieces joined. Nothing is
evaluated, so there are no operators; a missing value adds nothing.

In CEL, the same names have no `$`: a condition reads `object.status`, not
`$object.status`.

## Condition and branching syntax

Conditional logic lives in steps: `if` and `match` are step types, and can sit
anywhere in a step list beside any other step.

### if step

```yaml
- if: '"billing" in object.tags'
  then:
    - call: notifyBillingTeam
  else:
    - call: notifySupportTeam
```

`else:` is optional. `if` steps can appear at any position in a step list and
can be nested.

### match step

```yaml
- match: object.category
  when:
    billing:
      - call: routeToBilling
    technical:
      - call: routeToEngineering
    account:
      - call: routeToAccounts
```

`when:` keys are the matched values. Each branch is a step list. `match` steps
can appear anywhere in a step list beside `if` and other step types.

## Function model

Procedures are called by name (string form). Calls by HTTP method use the
object form, with the method as the key.

```yaml
# Named procedure call, with optional parameters
- call: notifyTeam
  with: {team: billing, tags: [urgent]}

# HTTP call, inline form
- call: {POST: tickets/tickets/$object.duplicateOfId/reopen}
- call: {POST: tickets/comments, requestBody: {payload: {ticketId: $object.id, body: $request.note}}}
```

When a procedure declares `parameters:`, callers pass values with `with:`.
Inside the procedure, parameters are read as `$params.name`.

An HTTP call by method and path is the machine's own direct write. A create or
an update skips the API's checks — the create or update schema, the check
that a call stored in the record is one its operation would accept, the
operation's guards, refusing a duplicate — and is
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
operation by its `operationId`, in the `OperationCall` shape (the framework's
`defs/operations.yaml`) an Arazzo step names one with, or take a call held in
data, such as a call sent in the request body, with a value expression:

```yaml
- call:
    operationId: updateOrderItem
    parameters:
      - {name: orderId, in: path, value: $object.orderId}
      - {name: itemId, in: path, value: $item.id}
    requestBody: {payload: {quantity: $request.quantity}}
  runAs: caller
  catch:
    to: refused
    do:
      - set: {field: reason, value: $error.message}

- call: $request.call       # a call held in data
  runAs: caller
```

A call to an operation is made where it stands: a step after it runs after it.

An `operationId` is unique in the contract set, so a call names its operation
by the id alone: `operationId: updateOrderItem`. Validation reports an id two
documents declare (`duplicate-operation-id`), naming both; one in another
package can be renamed with an overlay.

`runAs` says who the call is made as. Either way, the call goes through the
API, so the operation's validation, its guards' conditions and refusing a
duplicate all apply. `system`, the
default, makes it as the system: it skips only role matching — who a guard's
`actors` allow — and its events name the system as who acted
(`authid: system`, `authtype: system`), their `causationid` linking them to
the event of what caused the call. `caller` makes it as whoever triggered the
action — in a reaction to an event, the system — under their roles, as making
it by hand would be. Salesforce Flow's run context and ServiceNow's Run As
make the same choice explicit. A client can't make a call as the system: a
role named `system` that it sends is only a role.

`catch` says what happens when the call fails: its `do:` steps run instead of
the action's, which are discarded, with what their calls changed in the
domain put back, the failure readable as `$error` — its HTTP `status`
alongside the shared Error shape's `code`, `message` and `details` — and the
action ends in `to` rather than its transition's. `as` names the failure
something else: `as: refusal` makes it `$refusal`. The action answers with the
call's failure, the record as it now is in `details`. With no `catch`, a
failed call fails the action, and nothing it did in its domain is saved.

`catch` borrows from two sources. The [Amazon States
Language](https://states-language.net/spec.html) puts a `Catch` on the task
itself, with no `try` around it; `as` and `do`, and `error` as the name when
`as` gives none, are [Serverless
Workflow](https://github.com/serverlessworkflow/specification/blob/main/dsl-reference.md)'s
catch. `to` is the DSL's own, as in a transition: the States Language's `Next`
names the next step of a workflow, where `to` names the state the record ends
in. It isn't named `onFailure`, which Arazzo — the scenarios' format — uses
for retrying or leaving a step.

In a reaction to an event, `catch` works the same way: `to` replaces the
reaction's transition, and with no `catch` nothing the reaction did in its
domain is saved. In a procedure, it ends the procedure: what its steps did is
undone and `do:` runs instead; a procedure has no transition, so `to` doesn't
apply. A failure no `catch` handles fails the action that called the
procedure. A failure a `catch` handles ends only its procedure, so a call that
may fail for one item of many, such as reopening a linked ticket that's
already open, goes in a procedure with its own `catch`, called for each item
from inside the `forEach`:

```yaml
- forEach: {in: $object.linkedTicketIds, as: linkedId}
  do:
    - call: reopenLinkedTicket
      with: {ticketId: $linkedId}    # read where the call stands: this item's id
```

`bind` keeps what the call answered for the steps after it: the whole body as
one variable, or fields of it as variables of their own. An order reads its
items this way before evaluating its discount:

```yaml
- call:
    operationId: getOrderPricingInputs
    parameters:
      - {name: orderId, in: path, value: $object.id}
  bind: $inputs
- evaluate: discount
  inputs:
    current: {items: $inputs.items}    # an input built from what was read
    customer: $inputs.customer
```

Only a call to an operation reports a failure or answers. Validation refuses
`catch` or `bind` on a call by method and path, or on a call to a procedure,
where it would never run.

The events a call causes name, as their `causationid`, the action's first
event — or, in a reaction, the event reacted to.

### fail step

`fail` stops an action or a reaction with an error, when something is wrong
that a guard can't see up front, such as an event whose data disagrees with
the record it's about. It carries an HTTP `status` and the shared Error
shape's `code` and `message`. An action answers with that error; a reaction
fails and the mock logs why. Either way, nothing it did is saved, as when a
call fails. Test what's wrong with `if:` first:

```yaml
- if: this.data.ticketId != object.id
  then:
    - fail: {status: 409, code: CONFLICT, message: "The reply names a ticket other than the one it was sent to."}
```

`fail` is the [Amazon States Language](https://states-language.net/spec.html)'s
`Fail`, which `catch` also comes from. A failed guard in a reaction skips it
quietly, since a reaction's guard says which events it's for; `fail` says that
an event it's for is wrong. It isn't named `raise`, which in SCXML and XState
sends an event.

### Context

`context:` declares named data bindings: each fetches a related record and
makes it available as `$name` or `$name.field` in steps. Context can be
declared at any scope where it makes sense:

| Scope | When to use |
|---|---|
| Machine | Stable configuration shared by all events, actions and procedures in the machine, such as named queues or config records. |
| Event subscription | Data specific to the event being handled, such as the record the event names. Looked up again for each event. |
| Action | Data specific to that action, such as a related record needed only for that operation. |
| Procedure | Additions for one procedure when the caller's scope doesn't already provide them. Most procedures need no local context: they inherit everything already in scope. |

Inner scope wins when the same alias appears at several levels. A binding may
refer to any alias already resolved above it in the same block or from any
outer scope.

```yaml
# Compact single-line form
context:
  - billingQueue: {from: tickets/queues, where: {name: billing}}
  - ticket: {from: tickets/tickets, where: {id: $this.subject}}
```

## Event model

A machine reacts to events in its `on:` section, and declares the events its
resource sends in `emits:`. The names follow XState's: `on` for what a machine
receives, `emit` for what it sends.

Reactions are named event subscriptions. Record creation, field changes and
timer callbacks use the same subscription model as events from other domains.

```yaml
on:
  - type: orders.order.refunded
    context:
      - ticket: {from: tickets/tickets, where: {orderId: $this.subject}}
    steps:
      - call: closeTicketForOrder
  - type: tickets.ticket.created
    steps:
      - call: routeToQueue
```

All events are CloudEvents. The `type:` field is the CloudEvents `type`
attribute.

Every event is named `{domain}.{resource}.{event}`: the domain as declared,
the resource as its schema is named in snake_case, and the event's own name. A
resource's created, updated and deleted events need no declaring. Every other
event a resource sends is declared once in its machine's `emits:`, with the
shape of its data, and a step sends it by that name:

```yaml
emits:
  - id: assigned
    description: The ticket was assigned, and to whom.
    schema:
      type: object
      required: [assignedToId]
      properties:
        assignedToId: {type: string, format: uuid}
actions:
  - id: assign
    steps:
      - set: {field: assignedToId, value: $caller.id}
      - emit: {event: assigned, data: {assignedToId: $caller.id}}   # tickets.ticket.assigned
```

An event is always named for the resource that sends it. A step with no data
to send writes just `emit: assigned`.

## Timer design

Time-based callbacks follow the same subscription model as all other events.
See [Decision 5](../decisions/behavioral-contract-dsl-0005-timer-as-event.md).

### Requesting and canceling a timer

A step requests a timer by emitting `platform.timer.requested`, and cancels it
by emitting `platform.timer.cancelled` with the same `timerId`. The framework
provides both events to every contract set:

```yaml
- emit:
    type: platform.timer.requested
    data:
      timerId: "tickets.first_response_deadline.{$object.id}"
      fireAfter: P2D   # ISO 8601 duration; use fireAt + fireOffset for deadline-relative
      calendarType: business   # count only business days; or: calendar
      callback: {event: tickets.ticket.first_response_deadline, data: {}}
- emit:
    type: platform.timer.cancelled
    data: {timerId: "tickets.first_response_deadline.{$object.id}"}
```

The framework also gives every state machine two procedures, `requestTimer`
and `cancelTimer`, that emit these events; call them with
`call: requestTimer` and `with:` the same fields. See
[Timers](timers.md#shared-procedures).

`fireAfter` takes an ISO 8601 duration (`P30D` = 30 days, `PT72H` = 72 hours).
Use `fireAt` with an ISO 8601 timestamp when the deadline is stored on the
record; combine it with `fireOffset` (e.g. `"-PT48H"`) to fire before it. See
[Timers](timers.md) for the full event contract.

To store a deadline on the record, set it to a time from now: `$now`, then
`+` or `-` and an ISO 8601 duration, as a timer's `fireAfter` is written —
`$now+P1D` is a day from now, `$now-PT30M` half an hour ago. `M` is months
before the `T` and minutes after it: `$now+P1M` is a month away, `$now+PT1M` a
minute. Here a resolved ticket gets a default date to close on, which its
timer reads back, so an overlay can change the default by replacing one
value:

```yaml
- if: '!has(object.autoCloseAt)'
  then:
    - set: {field: autoCloseAt, value: $now+P7D}
- emit:
    type: platform.timer.requested
    data:
      timerId: "tickets.auto_close.{$object.id}"
      fireAt: $object.autoCloseAt
      callback: {event: tickets.ticket.auto_close, data: {}}
```

### Receiving the callback

Each timer type is a named event. The machine subscribes to it directly, as it
subscribes to any other event:

```yaml
timers:
  - id: first_response_deadline
    description: Two business days to first respond to a ticket

on:
  - type: tickets.ticket.first_response_deadline
    steps:
      - call: {POST: tickets/tickets/$this.subject/escalate, requestBody: {payload: {reason: first_response_deadline_passed}}}
```

The `timers:` section declares the timer types the machine uses. The event is
named like every other event the resource sends, `{domain}.{resource}.{id}`:
`tickets.ticket.first_response_deadline` for a timer with id
`first_response_deadline` declared on the `tickets` domain's `Ticket`
machine. The timer service fires the callback event exactly as the request
gave it; nothing dispatches on a `timerType` field.

The timer service is a separate contract boundary; see [Timers](timers.md)
for the full event contract, timer id conventions and implementation
guidance. Because timers are events, timer behavior can be tested with the
same event stubs as any other event.

## Domain-owned HTTP endpoints

Each action in a state machine is a request the domain owns. The build
generates these action requests from the state machine and adds them to the
domain's OpenAPI document; the resource's other requests come from the
authored OpenAPI. So the state machine, not the OpenAPI document, is where
implementers and the mock server learn what each action request does.

The request's path follows from the resource and the action's `id`:

```
POST /{resources}/{id}/{actionId}
```

For example, the `resolve` action on `Ticket` in `tickets-state-machine.yaml`
generates:

```
POST /tickets/{ticketId}/resolve
```

served at the domain's address, named `resolveTicket`. Action ids are
kebab-case verbs (`resolve`, `request-info`). This naming ties the behavioral
contract, what the action does, who can call it and what state it produces,
to the generated OpenAPI path. An implementation of the domain implements
every action its state machine defines, and the mock server answers them from
the same definitions. See [Build and Release](build-and-release.md#3-generation)
for how generation works.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [CEL as the expression language](../decisions/behavioral-contract-dsl-0001-cel-as-the-expression-language.md) | CEL for every condition in the behavioral contracts |
| 2 | [Standards evaluation](../decisions/behavioral-contract-dsl-0002-evaluating-standards-as-alternatives-to-the-custom-dsl.md) | CNCF Serverless Workflow, BPMN 2.0 and CMMN were weighed as alternatives. No standard covers all three layers, so the DSL is the blueprint's own, with vocabulary from recognized concepts. |
| 3 | [Internal consistency](../decisions/behavioral-contract-dsl-0003-internal-consistency.md) | `if`/`match`/`when` as step types, `call:` for every invocation, guards as CEL conditions: one condition syntax in the execution layer |
| 4 | [Fully event-driven model](../decisions/behavioral-contract-dsl-0004-fully-event-driven-model.md) | Every reaction, including to creation, field changes and timer callbacks, is a named event subscription |
| 5 | [Timer-as-event](../decisions/behavioral-contract-dsl-0005-timer-as-event.md) | Timers are requested and delivered as events, with predictable timer ids. The timer service contract is the event boundary. |
| 6 | [Named RPC transitions, not PATCH](../decisions/behavioral-contract-dsl-0006-named-rpc-transitions-not-patch.md) | Each action is a named request; PATCH is for field updates. Named actions map to audit events and can take their own request bodies. |
| 7 | [Effects declared in state machine YAML](../decisions/behavioral-contract-dsl-0007-effects-declared-in-state-machine-yaml.md) | The contract is the specification: behavior can be inspected without reading code |
| 8 | [Reactive cross-domain coordination via event subscriptions](../decisions/behavioral-contract-dsl-0008-reactive-cross-domain-coordination-via-event-subscriptions.md) | Each domain handles its own reactions; the sending domain knows nothing of what happens downstream |

---

## References

- [Google CEL specification](https://github.com/google/cel-spec)
- [CNCF Serverless Workflow specification](https://serverlessworkflow.io/)
- [OMG BPMN 2.0](https://www.omg.org/spec/BPMN/2.0/)
- [OMG CMMN 1.1](https://www.omg.org/spec/CMMN/)
- [W3C SCXML](https://www.w3.org/TR/scxml/)
- [ISO 8601 Duration format](https://en.wikipedia.org/wiki/ISO_8601#Durations)
- [Build and Release](build-and-release.md)
- [Inter-Domain Communication](inter-domain-communication.md)
- [Timers](timers.md)
