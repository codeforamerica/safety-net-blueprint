---
description: "How state machine triggers become RPC endpoints, and how behavioral contracts are written."
---

# RPC & Behavioral Contracts

## RPC endpoints

- `path_pattern`: /{resources}/{resourceId}/{trigger}
- `method`: POST

RPC endpoints trigger state transitions defined in the state machine
contract. Declare each one as an entry in a machine's actions: array; the
mock registers it at startup, and the build documents it in the OpenAPI spec.

### Request

- `headers`:
  - `X-Caller-Id`
    - `required`: true
    - `description`: Identity of the caller; evaluated by guards that reference $caller.id
- `body`: Optional. Declare it on the action as schema.request.

### Success response

- `code`: 200
- `description`: Transition applied successfully
- `body`: Updated resource with new status

### Error responses

- `400`: Missing X-Caller-Id header
- `404`: Resource not found
- `409`: Transition not valid from current state, or a guard condition failed.
  Response body includes code: CONFLICT and a descriptive message.
- `500`: Unexpected server error

### Guards

Guards are preconditions evaluated before a transition is applied.
Defined in the state machine guards section and referenced by name
in each transition's guards array.

#### Context variables

- `$caller.id`: Resolved from the X-Caller-Id request header
- `$caller.roles`: Resolved from the X-Caller-Roles request header (comma-separated list)

### Validation exemptions

- Pattern validator skips CRUD POST rules (request body, 201, Location header)
- Detected by isActionPath(): paths with segments after the {id} parameter

## Behavioral contract steps

Steps appear in state machine actions (steps:), procedures (steps:), and a
machine's reactions to events (on[].steps:). Write each step as one of the
types below; behavioral-contract-dsl.md is the full reference.

Step types:

```yaml
set:
  field: <fieldName>
  value: <literal | $now | $caller.id | $request.fieldName | $object.fieldName>
  Sets a field on the resource being operated on.

emit:
  event: <name>                 # e.g. "submitted" → emitted as intake.application.submitted
  data:
    <key>: <value expression>   # $now, $object.field, $request.field, etc.
  Emits an event the machine declares under emits:, named {domain}.{resource}.{name} —
  the domain as declared, the resource's schema name in snake_case. With no data,
  write just `emit: <name>`. To send an event another domain declares, such as
  platform.timer.requested, write `emit: {type: <full type>, data: {...}}`.

call: <procedureId>
  with:
    <param>: <value expression>
  Runs a procedure the machine or its file declares, or one of the framework's (requestTimer, cancelTimer).

call:
  # By method and path — the machine's own write, for its own domain's records:
  POST: <path>                  # e.g. workflow/tasks, intake/applications/$application.id/open
  requestBody:
    payload:
      <key>: <value expression>
  PATCH: <path>                 # e.g. intake/applications/$this.subject
  requestBody:
    payload:
      <fieldName>: <value expression>   # or {$push: <value>} to append to an array field
  A POST to a collection creates a record there; a POST to an action runs
  it as the system, its from: and conditions still checked; a PATCH updates
  a record. A call that fails fails the action or reaction that made it.
  The action and its calls to its own domain are one transaction: nothing
  they changed in the domain is kept, and none of their events is sent.
  A call to another domain is done once it succeeds; when a later failure
  has to undo it, handle the failure with catch: and call what undoes it.
  Call an action only on a record in a state it accepts: test the state
  with if: first.

call:
  # By operationId — the validated path; use it for another domain's records:
  operationId: <operationId>
  parameters:
    - {name: <name>, in: path, value: <value expression>}
  requestBody: {payload: {...}}
  runAs: system                 # or caller
  catch: {to: <state>, do: [<steps>]}   # optional: what to do when the call fails
  bind: $<name>                 # optional: keep what the call answered

evaluate: <rulesetName>
  inputs:
    <input>: <value expression>
  bind: $<name>
  Evaluates a ruleset the machine's own domain's *-rules.yaml files declare, and binds
  its result. Name only your own domain's rulesets: validation refuses another domain's.

if: <CEL condition>
  then: [<steps>]
  else: [<steps>]               # optional

match: <CEL expression>
  when:
    <value>: [<steps>]

forEach: {from: <domain/collection>, where: {<field>: <value expression>}, as: <alias>}
  do: [<steps>]
  Runs do: once per matching record, or once per record with no where:;
  forEach: {in: <value expression>, as: <alias>} runs it once per item of a list.
  Use a CEL where: string, as a context binding takes, for more than
  equality: where: 'item.applicationId == object.id && item.status != "closed"'
  A from:, here or in a context binding, can also read a registry's
  entries, each with its id: from: platform/registry/<domain>/<type>.
```

Expressions (paths, body values, and set: value: all use the same syntax):

```text
$alias.field    — value from a context binding alias (e.g. $application.id, usable in paths and bodies)
$this.field     — value from the current event or resource envelope (dot-path supported)
$object.field   — value from the resource being operated on
$request.field  — value from the operation request body
$now            — current ISO timestamp
$params.field   — an argument a procedure was called with (with:)
<literal>       — string, number, boolean, or null
```

To build a string from several values, embed expressions in braces, as
OpenAPI runtime expressions are embedded in strings:

```yaml
timerId: "workflow.{$params.timerType}.{$object.id}"
```

Each {$…} is looked up like a lone expression and the pieces joined. Nothing
is evaluated, so there are no operators; a missing value contributes nothing.

Conditions are CEL, with no dialect: a guard's condition, if:, match:, a
where: string in a context binding or forEach, a composition's filter:,
x-derived, a metric's filter: and an SLA type's conditions (autoAssignWhen,
pauseWhen and the rest). They are evaluated by a spec-compliant
implementation (@bufbuild/cel), so an expression that is not CEL is refused,
not run some other way. JSON Logic is refused by validation, which shows the
CEL to write instead.

- Names are unprefixed: caller, object, request, params, this (the event),
  now, and each context binding by its alias. `$` is value-expression
  syntax, above, and not CEL.
- In a where: string, a metric's filter: and a composition's filter:,
  item is each record searched, counted or returned: item.status ==
  "pending" && item.taskId == object.id, item.type ==
  "workflow.task.created", item.category == section.name (a sectionView
  names the section it fills as section).
- In an SLA type's conditions, object is the record its clock runs on:
  object.status in ["awaiting_client", "awaiting_verification"].
- In x-derived, object is the record being returned:
  object.programsAppliedFor.size().
- A field a record does not have is an error, not null, as CEL makes a
  missing key in a record; the condition does not match. Test for it with
  has(): !has(item.assignedToId) for an unassigned task, and
  !has(object.escalatedAt) || object.escalatedAt == null for a field that
  can also hold null.
- A binding that found no record is null; test the binding, not a field
  through it: reviewTask != null.
- List membership is `x in list`; contains() is for strings.

### Step types

- set
- emit
- call
- fail — fail: {status, code, message} — stop the action or reaction with an error
- evaluate
- if
- match
- forEach

### Call forms

- procedure — call: \<procedureId>, with with: arguments
- method_and_path — call: {POST|PATCH: \<path>, requestBody: {payload: ...}} — the machine's own domain
- operation — call: {operationId: ..., parameters: ..., requestBody: ...} — any domain

## Behavioral YAML

Sub-Resource Path Patterns

Paths that nest a child resource under a parent, distinct from RPC trigger paths.
The noun/verb distinction determines which pattern applies:

```text
Noun  → sub-resource (this section):  GET /applications/{id}/documents
Verb  → RPC transition (rpc_endpoints): POST /applications/{id}/submit
```

Both use the /{resources}/{resourceId}/{segment} structure. The segment is a
noun (plural for collections, singular for singletons) for sub-resources and a
verb (action word) for RPC endpoints.

### Collection format

Always use arrays for config item collections — never object-as-map.
Each item carries an identity field (id) instead of being keyed
by property name.

Why: Arrays support overlay filter targeting (e.g., [?(@.id == 'foo')]).
Consumers that need O(1) lookup by id build an index map at load time.
Object-as-map is appropriate ONLY in OpenAPI schemas (properties:) where
merge-by-key semantics are intentional and well-understood.

- `preferred`: array with id field
- `avoid`: object-as-map
- `rationale`: Arrays allow overlay filter expressions to target individual items.
  Consumers build index maps at load time when O(1) lookup is needed.

#### Examples

```yaml
# Correct — arrays
states:
  - id: pending
    description: In the queue, waiting to be claimed.
  - id: in_progress
    description: Claimed, and being worked.
guards:
  - id: callerIsAssignedWorker
    condition: object.assignedToId == caller.id
actions:
  - id: complete
    schema:
      request:
        type: object
        properties:
          outcome:
            type: string
        required: [outcome]
# Incorrect — avoid
states_avoid:
  pending:
    description: In the queue, waiting to be claimed.
guards_avoid:
  callerIsAssignedWorker:
    condition: object.assignedToId == caller.id
```

### Identity fields

Identity field naming:

* Use id: for items that represent named concepts (states, guards, slaTypes, metrics)

- `states`: id
- `guards`: id
- `slaTypes`: id
- `metrics`: id

RPC endpoints (POST with action verbs) are generated from state machine actions.
REST endpoints follow standard CRUD patterns below.
