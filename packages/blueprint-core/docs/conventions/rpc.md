---
description: "How to declare state machine actions, which become RPC endpoints, and how to write a machine's steps and its lists of states, guards and actions."
---

# RPC & Behavioral Contracts

The [behavioral contract DSL](../concepts/behavioral-contract-dsl.md)
explains state machines, their steps and their expressions. These are the
rules for writing them.

## RPC endpoints

Declare each request that moves a record between states as an entry in its
machine's `actions:`, never as a hand-written operation. The build adds it
to the API as `POST /{resources}/{resourceId}/{action-id}`, named for the
action and the resource (`resolve` on `Ticket` is `resolveTicket`), and
marks it with [`x-relationship`](extensions.md#x-relationship)
`type: state-machine-action`; the mock serves it from the machine. The
build refuses a hand-written operation that a generated one would replace.

### Request

- Who's calling: as the set's security schemes say, in the framework's
  [components/security-schemes.yaml](../../base-contracts/components/security-schemes.yaml).
  By default that's the `X-Caller-Id` header, with roles in
  `X-Caller-Roles`; a deployment that signs callers in with a token, such
  as OpenID Connect, overlays the schemes, and the caller's id and roles
  come from the token's claims. See
  [The caller](../concepts/identity-access.md#the-caller).
- The body: optional. Declare it on the action as `schema.request`.

### Success response

An action answers `200` with the record as its steps leave it, or with what
the action's `response:` declares.

### Error responses

The mock checks who is calling, then the request body, then the
conditions, and answers with the first that fails:

- `400`: No caller identified.
- `403`: The caller has none of the roles in the action's guards
  (`actors`).
- `404`: No record with that id.
- `409`: The record isn't in a state the action starts from, or a guard's
  condition failed. The body has `code: CONFLICT` and a message saying
  which condition.
- `422`: The body doesn't match `schema.request`.
- `500`: An unexpected server error.

### Guards

Write what must hold before an action runs as guards: named conditions in
the machine's `guards:`, listed by name in each guard clause's
`conditions:`, beside the roles allowed (`actors:`). Read the caller in a
condition as `caller.id` and `caller.roles`. See
[Expressions](../concepts/behavioral-contract-dsl.md#expressions).

### Validation

Validation doesn't hold an action's path to the rules for creating a
record (a request body, a `201`, a `Location` header): a path with a
segment after its last path parameter is an action.

## Sub-resources and actions

A path that nests a record under another, and an action's path, have the
same shape, `/{resources}/{resourceId}/{segment}`. Make the segment a noun
for a sub-resource (plural for a collection, singular for a singleton), and
a verb for an action:

```text
Noun → sub-resource:  GET /tickets/{ticketId}/comments
Verb → action:        POST /tickets/{ticketId}/resolve
```

See [Sub resource paths](resources.md#sub-resource-paths).

## Steps

Steps appear in an action's `steps:`, a procedure's `steps:` and a
machine's reactions to events (`on[].steps:`). The
[behavioral contract DSL](../concepts/behavioral-contract-dsl.md) explains
each step; this is a summary to write them from.

### Rules

- Write every condition in CEL, with no dialect: a guard's condition,
  `if:`, `match:`, a `where:` string in a context binding or `forEach`, a
  composition's `filter:`, `x-derived`, a metric's `filter:` and an SLA
  type's conditions. They're evaluated by a spec-compliant implementation
  (`@bufbuild/cel`), so an expression that isn't CEL is refused, not run
  some other way. Validation refuses JSON Logic and shows the CEL to write
  instead.
- Change your own domain's records with a call by method and path; call
  another domain's operations by `operationId`. Validation warns about a
  call by path into another domain.
- Call an action only on a record in a state it accepts: test the state
  with `if:` first.
- When a later failure has to undo a call to another domain, which can't
  be rolled back, handle the failure with `catch:` and call what undoes it.
- `evaluate:` only your own domain's rulesets, those its `*-rules.yaml`
  files declare; validation refuses another domain's.
- Send an event your machine declares by its short name (`emit: resolved`);
  the build names it `{domain}.{resource}.{event}`. To send an event
  another domain declares, such as `platform.timer.requested`, give its
  full `type`.

### Step types

```yaml
set: {field: FIELD, value: VALUE}           # set a field on the record
emit: EVENT                                 # or {event: EVENT, data: {...}},
                                            # or {type: FULL_TYPE, data: {...}}
call: PROCEDURE                             # with: {PARAM: VALUE}; the machine's,
                                            # its file's, or requestTimer, cancelTimer
call: {POST: PATH, requestBody: {payload: {...}}}    # create, or take an action as the system
call: {PATCH: PATH, requestBody: {payload: {...}}}   # update; {$push: VALUE} appends to a list
call:                                       # an operation, in any domain
  operationId: ID
  parameters: [{name: NAME, in: path, value: VALUE}]
  requestBody: {payload: {...}}
runAs: system                               # or caller
catch: {to: STATE, do: [STEPS]}             # optional: what to do when the call fails
bind: $NAME                                 # optional: keep what the call answered
evaluate: RULESET                           # inputs: {INPUT: VALUE}; bind: $NAME
fail: {status: 409, code: CODE, message: TEXT}       # stop with an error
if: CONDITION                               # then: [STEPS]; else: [STEPS]
match: EXPRESSION                           # when: {VALUE: [STEPS]}
forEach: {from: DOMAIN/COLLECTION, where: {FIELD: VALUE}, as: ALIAS}   # do: [STEPS]
forEach: {in: VALUE, as: ALIAS}             # once per item of a list
```

A `where:` in `forEach` or a context binding may also be a CEL string, for
more than equality: `where: 'item.ticketId == object.id && item.status !=
"closed"'`. A `from:` can also read a registry's entries, each with its
id: `from: platform/registry/DOMAIN/TYPE`.

### Value expressions

Paths, body values and `set:` values use the same expressions:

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

To build a string from several values, put expressions in braces, as
OpenAPI runtime expressions sit in strings:
`timerId: "tickets.{$params.timerType}.{$object.id}"`. Each `{$…}` is
looked up like a lone expression and the pieces joined. Nothing is
evaluated, so there are no operators; a missing value adds nothing.

### In CEL

- Names have no prefix: `caller`, `object`, `request`, `params`, `this`
  (the event), `now`, and each context binding by its alias. `$` belongs
  to value expressions, not CEL.
- In a `where:` string, a metric's `filter:` and a composition's `filter:`,
  `item` is each record searched, counted or returned:
  `item.status == "open" && item.ticketId == object.id`. A `sectionView`
  names the section it fills as `section`: `item.category == section.name`.
- In an SLA type's conditions, `object` is the record its clock runs on:
  `object.status in ["waiting_on_customer"]`.
- In `x-derived`, `object` is the record being returned:
  `object.tags.size()`.
- A field a record doesn't have is an error, not null, so the condition
  doesn't match. Test for it with `has()`: `!has(item.assignedToId)` for
  an unassigned ticket, and
  `!has(object.escalatedAt) || object.escalatedAt == null` for a field that
  can also hold null.
- A binding that found no record is null; test the binding, not a field
  through it: `reviewTask != null`.
- Test list membership with `x in list`; `contains()` is for strings.

## Lists in behavioral contracts

### Collection format

Write each list in a state machine, such as its `states`, `guards`,
`actions` and `procedures`, and the `entries` of a config catalog, as an
array, each item with an `id`, never as an object keyed by id. An overlay
can then target one item with a filter
(`$.states[?(@.id == 'resolved')]`), and code that needs to look items up
by id builds an index when it loads the file.

Some lists are keyed by name, as their schemas define them: a config
file's catalogs (`categories:`), a registry's `entries`, and an OpenAPI
schema's `properties`. Write those as their schemas say.

#### Examples

```yaml
# Correct: arrays
states:
  - id: open
    description: Waiting for someone to work it.
  - id: resolved
    description: Done.
guards:
  - id: callerIsAssignee
    condition: object.assignedToId == caller.id
actions:
  - id: resolve
    schema:
      request:
        type: object
        properties:
          resolution:
            type: string
        required: [resolution]

# Avoid: objects keyed by id
states:
  open:
    description: Waiting for someone to work it.
guards:
  callerIsAssignee:
    condition: object.assignedToId == caller.id
```

### Identity fields

Name the identity field `id` on items that are named concepts, such as
`states`, `guards`, `actions`, `slaTypes` and `metrics`.
