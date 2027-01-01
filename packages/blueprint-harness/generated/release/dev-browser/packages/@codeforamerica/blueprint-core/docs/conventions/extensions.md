---
description: "Every x- extension the blueprint defines, in OpenAPI, AsyncAPI, Arazzo and overlay documents: where it goes, what it holds and when to use it."
---

# Extensions

The x- extensions the blueprint defines, in alphabetical order. OpenAPI,
AsyncAPI, Arazzo and Overlay all allow x- fields; each entry says which
documents and which place in them its extension goes.

## Definitions

What `x-api`, `x-caller`, `x-data-classification`, `x-derived`,
`x-domain`, `x-enum-source`, `x-pii`, `x-relationship`, `x-sortable`,
`x-status` and `x-unique-keys` may hold is defined in JSON Schema, one
definition per extension, named for it, in the framework's
[defs/extensions.yaml](../../base-contracts/defs/extensions.yaml)
(`https://contracts.codeforamerica.org/core/defs/extensions.yaml`).
Validation checks every x- field a contract has against the definition of
that name, and reports one that doesn't match (`extension-shape`). An x-
field the file doesn't define isn't checked against it: the Arazzo
extensions `x-actors`, `x-branch` and `x-internal`; `x-generated`, which
only the build writes; and a package's own. Validation checks `x-actors`
itself, as its entry says.
Where an extension may go, and what it must agree with in other contracts,
a definition can't say; validation checks those as each entry below
describes. When you change an extension here, change its definition too.

### Where each one goes

An extension is legal anywhere in OpenAPI, so one in the wrong place parses
and is then ignored: `x-status: deprecated` at the document root leaves the
API live. Validation reports `x-domain`, `x-enum-source`, `x-relationship`,
`x-sortable`, `x-status` and `x-unique-keys` written anywhere but the
`location` their entry gives (`extension-misplaced`). The list it checks is
`EXTENSION_LOCATIONS` in core's `src/extensions.js`; when you add an
extension that tools look for in one place, add it there too. Extensions not
on that list, a package's own among them, aren't checked.

### Not extensions

Settings for a whole contract set, such as `events.source`,
`relationships.style`, `casing`, `pagination.style` and `search.style`,
aren't extensions. Write them in the set's `blueprint.yaml`
([Settings](../guides/contract-sets.md#settings)).

### Warned about

Validation warns where a document still has one of these, which no tool
reads:

- `x-events`: the events an API sends are generated into an AsyncAPI
  document beside it ([Event catalog](events.md#event-catalog)). Remove it.
- `x-environments`: the node is kept in every environment. Write what
  differs in one environment in its release instead
  ([Release](../concepts/build-and-release.md#7-release)).
- `x-visibility`: who may call an API or an operation is its OpenAPI
  `security`. Remove it.

## x-actors

Names who takes part in an Arazzo scenario, and who acts in each step.
Arazzo allows x- extensions but has no field for this, so the name and
shape are ours. It's optional. When a scenario uses it, list every actor
once under `info`, with an `id`, the `name` the scenario's text uses for
them, and a one-sentence `description`. On a step, list the ids of the
actors involved in the order they act, starting with the one who starts
the step (a support agent who clicks resolve, then the software that sends
the request). Leave it off a step that only checks what happened. Use
exactly the listed name for an actor everywhere in the scenario's text,
never a second name for the same actor. A scenario isn't an actor.
Validation refuses an actor without an `id` or a `name`, an `id`
listed twice, and a step naming an id `info` doesn't list (`unknown-actor`).
The Explorer's Scenarios page shows each step's actors as
colored badges joined by arrows above its title, with the description on
hover.

- `location`: Arazzo `info` (the list of actors) and Arazzo step (the ids of
  a step's actors)
- `type`: array

### Fields

- `id`: (info form) The id steps use to name this actor.
- `name`: (info form) The name the badge shows and the text uses.
- `description`: (info form) Who this actor is, shown on hover.

### Example

```yaml
info:
  title: Resolving a ticket
  x-actors:
    - id: agent
      name: The support agent
      description: Works the ticket queue, and resolves tickets.
    - id: server
      name: The server
      description: Runs the contracts.
workflows:
  - workflowId: resolveTicket
    steps:
      - stepId: resolve
        x-actors: [agent, server]
```

## x-api

Names an API of its own within the document's domain, for a part of the
domain deployed apart from the rest. Leave it off a document that belongs
to its domain's own API, as nearly every document does. Use it when a part
of a domain runs somewhere else: a tickets domain's live chat might run in
the customer's browser, apart from the tickets it opens, so the chat's
documents, and its adapter's, declare `x-api: chat`. An API declared this
way gets its own events document (`tickets-chat-events-asyncapi.yaml`) and
receive operations (`ticketsChatReceives…`), and routing names it with its
domain (`domain: tickets`, `api: chat`). Its operations are still in its
domain's client and on its domain's API reference page. Its adapter's
address is named for both: `${TICKETS_CHAT_ADAPTER_URL}`. Name it
in lower case with dashes, unique within its domain; validation refuses any
other name (`extension-shape`), and an `x-api` on a document that isn't
OpenAPI or AsyncAPI (`invalid-api-name`).

- `location`: `info`, in OpenAPI and AsyncAPI documents
- `type`: string

### Example

```yaml
info:
  title: Ticket chat
  x-domain: tickets
  x-api: chat
```

## x-branch

Says whether an Arazzo workflow is part of a scenario's main path or one of
its other situations. Arazzo allows x- extensions but has no field for
this, so the name and values are ours. Use `main` on each workflow of the
main path (start, the normal use, stop) and `other` on each workflow for
another situation, such as a rejection, a pause or a dropped connection.
Leave it off a workflow that other workflows only run as a step. The
Explorer's Scenarios page lists a scenario's workflows under these two
branches, walks the main path first, and runs `main` or `other` on its
own.

- `location`: Arazzo workflow
- `type`: string
- `values`:
  - `main`
  - `other`

### Example

```yaml
workflows:
  - workflowId: startAndConnect
    x-branch: main
  - workflowId: connectionDrops
    x-branch: other
    steps:
      - stepId: connected
        workflowId: startAndConnect
```

## x-caller

Says where a security scheme finds the caller's fields: their `id`, their
`roles`, and any other field you name, such as the teams a caller works
on. Guards read them in CEL as `caller.id`, `caller.roles` and
`caller.teams`, and steps as `$caller.id`. Write it on each scheme in the
framework's `components/security-schemes.yaml` and in an overlay that
replaces it ([Security](security.md#shared-security-schemes)).

- For a scheme in a header (`type: apiKey`, `in: header`), the header's
  value is the caller's id, and each other field names the header it's
  read from. The framework's `callerId` scheme reads the id from
  `X-Caller-Id` and has `roles: X-Caller-Roles`.
- For a bearer token, OAuth 2.0 or OpenID Connect scheme, each field names
  the token claim it's read from. Without `x-caller`, or without a field,
  `id` comes from `sub` and `roles` from `roles`.
- Roles may be a list or a comma-separated string.

Give `id` the id your records hold for the caller, not the identity
provider's own id, when the two differ.

- `location`: a security scheme
- `type`: object, each field's value a header or claim name

### Example

```yaml
oidc:
  type: openIdConnect
  openIdConnectUrl: ${OIDC_DISCOVERY_URL}
  x-caller:
    id: userId
    roles: groups
    teams: teams
```

## x-data-classification

Marks a schema property that holds sensitive data, with the kinds of data
it holds. Use it on every property that holds one of the kinds below; give
more than one when a field is several kinds. The contract says only which
fields need protecting. How they're protected, such as encryption, masking
in logs and access control, is up to the adapters and whoever deploys the
system.

- `location`: schema property
- `type`: array of one or more of the values, each once

### Values

The framework has two:

- `pii`: personally identifiable information, which identifies a person,
  such as a name, an address, a date of birth or a national id or tax
  number.
- `phi`: protected health information.

When a set handles other kinds of regulated data, add a value for each with
an overlay on `defs/extensions.yaml` that appends to the list, so the
framework's values stay:

```yaml
overlay: '1.0.0'
info:
  title: Orders data classifications
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/defs/extensions.yaml
actions:
  - target: "$.$defs.x-data-classification.items.enum"
    description: Add payment card data
    update: [pci]
```

An [annotations file](../concepts/contract-metadata.md#annotation-properties)
can classify a field too, with `dataClassification`, which takes the same
values, the ones a set adds included.

### Example

```yaml
properties:
  email:
    type: string
    format: email
    x-data-classification: [pii]
  cardNumber:
    type: string
    x-data-classification: [pii, pci]   # pci added by the overlay above
```

## x-derived

Declares a CEL expression the mock server evaluates when it returns a
record, to fill in the field. The expression reads the record as `object`,
as a guard does, and is evaluated once per record; it can't read the other
records of a list. Any CEL works, evaluated by a spec-compliant
implementation (`@bufbuild/cel`), such as `object.tags.size()` or
`has(object.middleName) ? object.middleName : ""`. An expression that
doesn't evaluate, such as one reading a field the record doesn't have,
leaves the field out of the response, and the mock logs why. The mock fills
the field on every response: get, list, create and update. Seed data leaves
the field out, since it's never stored.

Declare the field in the resource's read schema (`{Resource}`), not the
writable base, and mark it `readOnly: true` too: the build doesn't add it,
and `readOnly` is what tells clients and generated code not to send the
field.

- `location`: schema property (on a computed field)
- `type`: string

### Example

```yaml
tagCount:
  type: integer
  readOnly: true
  x-derived: "object.tags.size()"
  description: How many tags the ticket has.
```

## x-domain

The domain a document belongs to. Required on every OpenAPI and AsyncAPI
document; validation reports one without it (`missing-domain`). Never infer
a domain from a document's folder or file name. Other documents that belong
to a domain, such as state machines, rules, compositions, annotations,
registries, config and mock data, declare it as a top-level `domain`;
shared building blocks, such as common schemas, components and state
machine libraries, declare none. A contract set's domains are the ones its
OpenAPI, AsyncAPI and rules documents declare; there is no separate list,
and a document naming a domain none of them declare fails validation. A
domain's documents are its own API, whatever their files are named: the
tickets domain's OpenAPI document and its rules document are both its API.
The domain has one address (`${TICKETS_URL}`), one client and one API
reference page with all of its APIs, and routing names its own API by the
domain. Declare [x-api](#x-api) for another API within it.

On an overlay, at its top level, `x-domain` names the domain the overlay
changes: each action applies to the one document of that domain where its
path exists
([Naming what an overlay changes](../guides/overlay-guide.md#naming-what-an-overlay-changes)).

- `location`: `info`; on an overlay, its top level. Validation also accepts
  it on an operation, where no tool reads it.
- `type`: string
- `required`: true

### Example

```yaml
info:
  title: Tickets API
  x-domain: tickets

# On an overlay
overlay: 1.0.0
info:
  title: Ticket priority
  version: 1.0.0
x-domain: tickets
actions:
  - target: $.components.schemas.TicketWritable.properties
    update:
      priority: { type: string, enum: [low, normal, high] }
```

## x-enum-source

Declares that a string field's valid values come from another contract
rather than being written in the OpenAPI document. Use it instead of an
`enum` list for values another contract defines: a state renamed or added
by overlay leaves a written enum stale, and the mismatch shows only at
runtime
([Cross-Artifact Impact of Field Renames](../guides/overlay-guide.md#cross-artifact-impact-of-field-renames)).
The build writes the values as the field's `enum` and keeps the annotation
beside them.

It takes four forms:

- A string, a collection expression: a list in another contract and the
  field to take from each of its items, `states[].id` for the ids of a
  state machine's states or `slaTypes[].id` for the ids of a domain's
  [SLA types](../concepts/behavioral-contract-dsl.md#sla-types), the
  deadlines its work must meet. States and SLA types come from the
  annotated document's own domain, since a machine's name is unique only
  within its domain; a domain with none of its own gets no enum and a
  warning.
- An object with `source` and `machine`, to take the states of one
  machine. Naming the machine is needed only when the domain's state
  machine files define several, but it's never wrong:
  `blueprint-scaffold` names it even for a domain's only machine.
- An object with `registry: TYPE`: the entry ids of the field's own
  domain's registry of that type, from every file of it, sorted. A
  registry's values may come from several files, such as a package's and
  the set's, so they're written nowhere as one list. A contract set adds a
  value with a registry file of its own; don't edit the framework's file.
  When the entries have a `title` or a `description`, the build writes the
  values as a `oneOf` instead of an `enum`, each value's `const` with its
  entry's `title` and `description`, so any OpenAPI tool shows what each
  value means. The entries' other fields stay in the registry. A field in a
  schema of no domain, such as the error's `code`, takes the platform's
  registry.

  ```yaml
  # Written:   code: { type: string, x-enum-source: { registry: problems } }
  # Built:
  code:
    type: string
    oneOf:
      - { const: NOT_FOUND, title: Not found, description: "The record or address doesn't exist." }
    x-enum-source: { registry: problems }
  ```
- `domains`: the domains the set's OpenAPI, AsyncAPI and rules documents
  declare, sorted.

In a schema that belongs to no domain, leave a field of states or SLA types
open, and list the values in each domain that uses it, as an `allOf` beside
the `$ref` (the `slaInfo` example below).

- `location`: schema property (a string field whose values come from
  another contract), or a named string schema such as `$defs.Domain`
- `type`: string or object

### Fields

- `source`: (object form only) A collection expression, `states[].id` or
  `slaTypes[].id`.
- `machine`: (object form only, optional) The `object` of the machine to
  take states from, among the state machines of the document's own domain.
  Without it, the states of every machine in that domain are pooled.
- `registry`: (registry form only) The registry type.

### Example

```yaml
# String form: a domain's states or SLA types
status:
  type: string
  x-enum-source: states[].id
  description: Current lifecycle state.

# A schema of no domain, narrowed in a domain that uses it: the
# framework's SlaInfo, to this domain's own SLA types
slaInfo:
  type: array
  items:
    allOf:
      - $ref: "https://contracts.codeforamerica.org/core/components/sla.yaml#/SlaInfo"
      - properties:
          slaTypeCode:
            x-enum-source: slaTypes[].id

# Object form: the states of one machine
status:
  type: string
  x-enum-source:
    source: states[].id
    machine: Ticket
  description: Current lifecycle status.

# Registry form: the entry ids of this domain's registry of a type
provider:
  type: string
  x-enum-source:
    registry: transcription-services

# The domains the set defines
Domain:
  type: string
  x-enum-source: domains
```

## x-generated

Marks a schema the build generated rather than one a contract declares.
Don't write it: the build writes `x-generated: section-enum` on the enum of
a [sectionView](../patterns/composition.md#sectionview) composition's
section names (`{Name}Sections`). No tool reads it; it tells someone
reading a built document that the schema has no source to edit.

- `location`: a component schema, in a built document
- `type`: string
- `values`:
  - `section-enum`

## x-internal

Marks an API that an Arazzo scenario uses only along the way, such as one
that sets up data or reads the event log, rather than one the scenario
shows how to use. The name and meaning follow the `x-internal` that
Redocly, Stoplight and Zuplo use to leave something out of documentation;
using it on a scenario's source is ours. Write `true` on each such source,
and leave it off the APIs the scenario is about. The Explorer links a
scenario from the reference page of each API it lists without
`x-internal`. A walkthrough of the framework's features, which isn't about
any one API, marks all of its sources. It's a documentation marker, not
access control: what may be called is the API's `security`.

- `location`: Arazzo source description
- `type`: boolean

### Example

```yaml
sourceDescriptions:
  - name: tickets
    url: ../tickets-openapi.yaml
    type: openapi
  - name: events
    url: https://contracts.codeforamerica.org/core/domains/platform/platform-events-openapi.yaml
    type: openapi
    x-internal: true
```

## x-pii

Marks a schema property that holds personal information. Validation warns
when a list endpoint lets callers sort by it (`sortable-sensitive-field`),
since sort order can reveal it. A field with any
[x-data-classification](#x-data-classification), and a field whose name
usually holds personal information, such as `email`, `phoneNumber` or
`dateOfBirth`, gets the same warning without it. Prefer
`x-data-classification`, which also says what kind of data the field holds;
write `x-pii: true` on a field that holds personal information none of its
values describes.

- `location`: schema property
- `type`: boolean

### Example

```yaml
properties:
  contactNote:
    type: string
    x-pii: true
```

## x-relationship

Declares how a field or an operation relates to another contract:

- On a uuid field that names another record (`type: fk`, the default when
  `type` is left out), the resource it names.
- On an operation the build generates (`type: state-machine-action`,
  `ruleset` or `composition`), the contract that produced it, so the
  Explorer and other tools can link the two both ways. Servers serve the
  operation from that contract, never from the operation: the mock serves
  an action from its state machine, a ruleset from its rules document and a
  composition from its compositions document, so each route has one source.
- On an operation something outside the contracts answers (`type:
  external`), such as an adapter's. Servers built from the contracts answer
  it only with a stub or by routing it, and otherwise with 501.

At an OpenAPI or AsyncAPI document's root, `type: external` makes the
whole API answered outside the contracts: an adapter. Every operation is
external. Name an adapter's
OpenAPI document `DOMAIN-adapter-openapi.yaml`; validation warns when the
name and the mark disagree. `blueprint-build --domain` writes `type: external` on every operation of an API kept only because a
chosen API calls it, so its contract is there and its behavior isn't.

Every field named `…Id` that holds a uuid must declare `x-relationship`,
`readOnly` ones included; validation fails with
`fk-x-relationship-required` otherwise. Only a field with `x-derived` is
exempt. A uuid naming something outside the contract set declares
`resource: External`.

- `location`: schema property (a field naming another record); operation
  (generated by the build, or one external operation); or the document
  root, with `type: external` only, for an adapter.
- `type`: object

### Fields

- `type`: Optional; `fk` when left out. One of `fk` (a field naming
  another record), `state-machine-action` (an operation generated from a
  state machine action), `ruleset` (an operation generated from a rules
  contract's ruleset), `composition` (an operation generated from a
  compositions contract), or `external` (answered outside the contracts,
  with no other field).
- `resource`: For `fk`, required: the name of the related schema
  (PascalCase, such as `Queue`). For `state-machine-action`: the resource
  whose machine declares the action (such as `Ticket`), since two machines
  in a domain can each have an action of the same name.
- `domain`: Optional for `fk`, where you leave it out for a resource in the
  same domain; not allowed for `external`; required for every other type.
  The domain that owns the referenced contract, such as `tickets`. It must
  be one of the set's domains.
- `style`: `fk` only. How the build writes the field. `expand` inlines the
  related resource beside the field, which stays, named without its `Id`
  suffix, as a `$ref` to the schema where it's declared (another
  document's by the relative path to it), so whatever reads the record, a
  state machine step among them, finds the id under the same name whatever
  the style. `expand` applies only to forward references; a
  back-reference is written as `links-only`
  ([Direction-aware expand](#direction-aware-expand)).
  `links-only` adds a `links` object beside the field without expanding
  it. Without a style, the set's `relationships.style` applies; with
  neither, the field is left as it is, and `x-relationship` is read only by
  tools such as the field inventory and diagrams. A polymorphic reference
  takes only `links-only`, written on the field itself; the set's style
  doesn't reach it. Its link goes to the record its type field names,
  record by record, and is left out when that type maps to `External`.
  Don't expand one: its record's shape changes with its type, so no one
  schema describes it.
- `fields`: `fk` with `style: expand` only. The related resource's fields
  to include, with dots for nested fields. Leave it out for all of them;
  when given, it isn't empty.
- `discriminator`: Polymorphic only (`resource: Polymorphic`), and required
  there. Name the field beside the id that says its type in
  `propertyName`, as OpenAPI's discriminator does, and make that field an
  enum. Each value names a resource in this domain in snake_case
  (`ticket_comment` → `TicketComment`). Write `mapping` for a value that
  doesn't, naming the resource as an `fk` does (`comment: { resource:
  TicketComment }`), with `domain` for one in another domain (`order: {
  resource: Order, domain: orders }`), or map it to `External` for
  something outside the contracts. A framework field leaves the enum to the
  contract set, which adds it, and the mapping for each value from another
  domain, by overlay.
- `onDelete`: `fk` only. What deleting the named record does to this one,
  as SQL's ON DELETE. Write `cascade` when this record can't outlive the
  one it names, such as a ticket's comments: deleting the named record
  deletes this one too, and the records a cascade reaches from it. Leave it
  out to refuse that delete with 409 while this record names it (SQL's
  RESTRICT). `cascade` is the only value; `External` references take none. A
  record with several such fields declares each separately: an attachment
  that names both a comment and its ticket, each with `onDelete: cascade`,
  is deleted with either.
- `id`: Every type but `fk` and `external`. The identifier of the contract
  element within its domain: for `state-machine-action`, the action id; for
  `ruleset`, the ruleset name; for `composition`, the composition name.

### Example

```yaml
# A field naming a record in the same domain (type left out: fk)
queueId:
  type: string
  format: uuid
  x-relationship:
    resource: Queue
    style: expand

# Deleted with the ticket it names
ticketId:
  type: string
  format: uuid
  x-relationship:
    resource: Ticket
    onDelete: cascade

# Polymorphic: the type field beside the id names the resource
subjectType:
  type: string
  enum: [ticket, comment, order]
subjectId:
  type: string
  format: uuid
  x-relationship:
    resource: Polymorphic
    discriminator:
      propertyName: subjectType
      mapping:
        comment: { resource: TicketComment }            # ticket → Ticket by name
        order: { resource: Order, domain: orders }      # another domain's
    onDelete: cascade

# A record in another domain
orderId:
  type: string
  format: uuid
  x-relationship:
    resource: Order
    domain: orders

# Document root: an adapter, whose every operation is answered outside the contracts
openapi: 3.1.0
x-relationship:
  type: external

# Operation generated from a state machine action
post:
  operationId: resolveTicket
  x-relationship:
    type: state-machine-action
    domain: tickets
    resource: Ticket
    id: resolve

# Operation generated from a rules contract's ruleset
post:
  operationId: evaluateTicketPriority
  x-relationship:
    type: ruleset
    domain: tickets
    id: ticketPriority

# Operation generated from a compositions contract
get:
  operationId: getTicketSummary
  x-relationship:
    type: composition
    domain: tickets
    id: ticketSummary
```

### How the build writes a relationship

A field that holds another record's id is a plain string in the contracts.
Its style, or the set's `relationships.style`
([Settings](../guides/contract-sets.md#settings)), says how the build
writes the related record into the built contracts:

- `links-only`: adds a read-only `links` object beside the field, with a
  link to the related record.
- `expand`: adds the related record beside the field, which stays.

The set's style is for what a client reads. A request body sends plain ids,
so the build leaves every schema a request body reaches as written: the one
an operation names as its body, such as `TicketCreate`, and every schema
that one composes or refers to, such as `TicketWritable`. For a field
declared in one of those, the build writes the style into each read schema
that composes it instead, in the read schema's own part. So with
`Ticket: allOf: [TicketWritable, {…}]`, `Ticket` has the added property and
`TicketCreate` and `TicketUpdate` take the id alone.

A field's own `style` is written into the schema that declares the field,
request bodies included. `links-only` is safe there, since `links` is
read-only. For `expand` on a field a client sets, declare the field in the
read schema's own part with its `style`, so the create and update bodies
don't take the related record.

Add `x-relationship` to a field, or change its `style`, with an overlay
([Overlay Guide](../guides/overlay-guide.md)):

```yaml
x-domain: tickets
actions:
  - target: $.components.schemas.Ticket.allOf[1].properties
    description: Expand the assignee with some of their fields, when a ticket is read
    update:
      assigneeId:
        type: string
        format: uuid
        x-relationship:
          resource: Agent
          style: expand
          fields: [id, name]
```

#### links-only

```yaml
# TicketWritable.assigneeId names an Agent; Ticket composes TicketWritable.
# Result, in Ticket's own part (TicketWritable keeps assigneeId as it was):
Ticket:
  properties:
    links:
      type: object
      readOnly: true
      properties:
        assignee:
          type: string
          format: uri-reference
```

#### expand

The new field is named for the id field without its `Id` suffix, and the
response's shape is fixed when the contracts are built, with no query
parameters.

Without `fields`, the new field is a `$ref` to the related schema where
it's declared, and example data is expanded recursively. A schema in
another document, such as another domain's, is referred to by the relative
path to that document, not copied into this one. When the related schema
has `x-relationship` fields of its own, those are expanded too, in the
schema and the example data. Its id fields without `x-relationship` stay
plain ids.

```yaml
# Ticket's own part declares assigneeId with
# x-relationship: { resource: Agent, style: expand }. Result:
Ticket:
  properties:
    assigneeId:
      type: string
      format: uuid
    assignee:
      $ref: '#/components/schemas/Agent'

# With Agent in the agents domain's document instead,
# x-relationship: { resource: Agent, domain: agents, style: expand }:
#   assignee:
#     $ref: '../agents/agents-openapi.yaml#/components/schemas/Agent'

# Example data (when Agent.teamId has x-relationship: { resource: Team, style: expand }):
# TicketExample1.assignee:
#   id: 8c5e…
#   name: Jane Smith
#   team:            expanded, because Agent.teamId also has x-relationship
#     id: 41f0…
#     name: Hardware
#   deskId: 9b2d…    kept as a plain id: no x-relationship
```

With `fields`, the new field is an object with only those fields:

```yaml
# x-relationship: { resource: Agent, style: expand, fields: [id, name] }. Result:
Ticket:
  properties:
    assignee:
      type: object
      properties:
        id: { type: string, format: uuid, readOnly: true }
        name: { type: string }
```

#### Fields along a chain

Use dots in `fields` to reach into related records along a chain of ids.
Each segment before the last must be an id field, named without its `Id`
suffix, that has `x-relationship` on the schema it passes through. Dots
work to any depth, and example data follows them, joining ids across
example files.

```yaml
# Comment.ticketId → Ticket, Ticket.assigneeId → Agent
x-relationship:
  resource: Ticket
  style: expand
  fields:
    - id              # Ticket.id
    - status          # Ticket.status
    - assignee.id     # Ticket → Agent → id
    - assignee.name

# Result:
Comment:
  properties:
    ticket:
      type: object
      properties:
        id: { type: string, format: uuid }
        status: { type: string }
        assignee:
          type: object
          properties:
            id: { type: string, format: uuid }
            name: { type: string }
```

Choose how far along a chain to go for each field:

```yaml
fields:
  - id
  - assigneeId          # the id, as it is
  - assignee.id         # one step: Ticket → Agent
  - assignee.team.name  # two steps: Ticket → Agent → Team
```

#### Direction-aware expand

`expand` is for forward references: a record pulling in a record it
depends on. The build tells direction from the API's paths: a sub-resource
(such as `Comment`, served at `/tickets/{ticketId}/comments`) has a
back-reference to its parent (`Ticket`), while records under the same
parent, and top-level records, have forward references to each other. The
set's `expand` applies only to forward references; on a back-reference it
would put the parent inside every child, and so inside every place the
child appears.

| Configuration | What the build does |
|---|---|
| The set's `expand`, forward reference | Expands it |
| The set's `expand`, back-reference | Writes `links-only` instead, without a warning; the id stays |
| The field's `style: expand`, forward reference | Expands it |
| The field's `style: expand`, back-reference | Expands it to its `fields`; stops when `fields` is missing or empty |
| The field's `style: links-only`, either direction | Writes `links-only`, whatever the set's style |
| A reference to another domain (`domain:` given) | Treats it as forward: direction from paths only means something within one domain |

`fields: []` stops the build: it would give an object with no properties.

Two schemas at the same level, neither a parent of the other, can both
`expand` each other. When example data forms a cycle (a ticket's
`assigneeId` names an agent whose `currentTicketId` names the ticket), the
build stops expanding at the repeated record, includes only its `id`, and
warns, naming the cycle. In the schemas, expanding both in full gives
circular `$ref`s: valid OpenAPI, but most code generators and documentation
tools can't handle it. The build warns about such a cycle; break it by
giving at least one of the two a `fields` list, which makes an inline
object rather than a `$ref`.

## x-sortable

Declares the sort behavior of a list operation: which fields a client may
name in `?sort=`, the sort when `?sort=` is left out, the tie-breaker
appended for stable paging, and an optional cap on the number of fields a
client may send. An operation that references the `SortParam` component
must declare `x-sortable`; an operation without it refuses any `?sort=`
with 400 `INVALID_SORT_FIELD`. See [Sorting](http.md#sorting) for what
validation checks. Never list a field whose
order would leak information, such as a national id or tax number, a date
of birth, an internal risk score or a sensitive flag, even when it's
sortable: paging through a sort can reveal its values without the field
being shown.

- `location`: list operation (beside `parameters` and `responses`)
- `type`: object

### Fields

- `fields`: Required. The field names a client may include in `?sort=`,
  with dots for nested fields (`name.lastName`). Every entry must be a
  property of the resource's response schema.
- `default`: Optional. The sort applied when the client leaves out
  `?sort=`, comma-separated, in the query parameter's syntax. Every field
  in it must be in `fields`. Without it, only the tie-breaker orders the
  results.
- `tieBreaker`: Optional, `id` by default. One field name appended to every
  sort so the order is always the same, for stable paging. An explicit
  `null` turns it off; don't, unless you must.
- `maxFields`: Optional. The most fields a client may include in `?sort=`.
  Without it, a server applies its own limit (5 in the mock server).

### Example

```yaml
paths:
  /tickets:
    get:
      operationId: listTickets
      x-sortable:
        fields: [createdAt, priority, dueDate, status]
        default: -priority,dueDate
        tieBreaker: id
        maxFields: 3
      parameters:
        - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/SortParam"
```

## x-status

The implementation status of an API. It's optional; write it in an
OpenAPI document's `info`, as `blueprint-scaffold domain` does (`alpha`).
The Explorer shows it as a badge on its APIs page, and shows a document
without one as `planned`. A
document whose status is `deprecated` is left out: it isn't built,
validated, served or given a client. On an operation it's a note for
readers; no tool reads it there.

- `location`: `info` or operation
- `type`: string
- `values`:
  - `planned`: designed, not built.
  - `alpha`: early; breaking changes expected.
  - `beta`: complete, being made stable.
  - `stable`: ready for production; changes follow semantic versioning.
  - `deprecated`: retired; tools leave the document out.

### Example

```yaml
info:
  title: Ticket API
  version: 0.1.0
  x-domain: tickets
  x-status: alpha
```

## x-unique-keys

Declare `x-unique-keys` on a resource's schema when the same record must
not be made twice, such as a second open ticket for the same order. List each key's fields; add a CEL `where`, with the record as
`item`, when only some records count, as a partial unique index does. The
mock refuses a repeat with 409, naming the record it repeats. Each key is
checked on its own, and a new record is checked as it would be stored, in
its state machine's initial state. Values compare as written, except that
text is trimmed, runs of spaces made one and case ignored; a date-time is
the instant it names; and an object's keys may come in any order. The name
follows LinkML's `unique_keys`; `where` follows PostgreSQL's partial unique
indexes.

- `location`: a component schema's top level (the resource's schema)
- `type`: array

### Fields

- `fields`: Required. The fields whose values, together, identify a record,
  with dots for nested fields. A field holding an operation call
  (`OperationCall`) compares by what the call does: its operation, its path
  and query parameters in any order, and its body, but not headers or
  cookies. In a JSON Patch, the id of each record an `add` puts in compares
  by its order of appearance, so the same new record proposed again under a
  fresh id matches.
- `where`: Optional. A CEL condition with the record as `item`. Only records
  it's true for, new and existing, count. Write it with `item.` and
  `has()`, as a context binding's `where` is written.

### Example

```yaml
components:
  schemas:
    Ticket:
      x-unique-keys:
        - fields: [orderId, category]
          where: item.status in ["open", "waiting_on_customer"]
```
