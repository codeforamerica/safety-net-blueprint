---
description: "How to name paths, operations, schemas, fields, files, events and domains, where to define schemas, and how to write a spec."
---

# Naming & Authoring Style

How to name what a contract declares, where to define schemas, and how to
write a spec.

## Naming

### Casing

Pick a name's casing by what kind of name it is, so the casing tells a
reader what they're looking at.

- A type name: PascalCase. Code generators turn schemas into classes,
  which every mainstream language names in PascalCase.
- A JSON field or a name code calls: camelCase, the default in JavaScript
  and most JSON APIs.
- A name that ends up in a URL or a file name: kebab-case, the usual form
  for both.
- A value a contract set defines, such as an enum value, a state id or the
  id of an entry in a registry, a named list other contracts cite:
  snake_case, the most common casing for JSON values
  (GitHub, Stripe). Values are stored and compared in rules, so they keep
  one casing.
- A keyword the framework defines, which you write but don't choose, such
  as `state-machine-action` or `links-only`: kebab-case, as the framework
  declares it.

Write a reference to a name as the name is declared.

### Paths

URL path segments: kebab-case.

REST example: `/user-profiles`, `/order-items`

RPC example: `/tickets/{ticketId}/resolve`

### Path parameters

Path parameters: camelCase inside braces.

Example: `/users/{userId}`, `/orders/{orderId}`

### Query parameters

Query parameters: camelCase.

Example: `?limit=10`, `?sort=-createdAt`

Exception: the event log's filters named for CloudEvents attributes are
lowercase, as CloudEvents names them: `traceid`, `causationid`.

### Operation IDs

Operation IDs: camelCase, a verb and a noun.

REST example: `listTickets`, `createTicket`, `getTicket`

RPC example: `resolveTicket`, `reopenTicket`. The build names an action's
operation for the action and its resource: `resolve` on `Ticket` is
`resolveTicket`.

AsyncAPI operations the build generates: `send` and the event, for the one
API that sends it (`sendTicketsTicketResolved`), and for each API that
receives it, the API's name, `Receives` and the event
(`notificationsReceivesTicketsTicketResolved`), so every id is unique.

A running adapter's operations: what the resource asks of it, a verb and
the work, such as `startStream`, `pauseStream`, `stopStream`
([Adapter](../patterns/adapter.md)).

### Operation references

To name an operation from a state machine call, a routing entry or any
other contract, use its id, which is unique in the contract set; validation
refuses one two documents declare (`duplicate-operation-id`). An Arazzo step
writes `$sourceDescriptions.NAME.ID`, as Arazzo requires once it has more
than one source.

Example: `notificationsReceivesTicketsTicketResolved`

### Schemas

Schema and component names: PascalCase.

Example: `Ticket`, `TicketCreate`, `TicketList`

### Resource references

To name a resource from another contract, use the schema its endpoints
return, as declared. `x-relationship`'s `resource`, a state machine's
`object`, a config catalog's `resource` and a composition's `resource` all
name it this way. Not the path segment (`comments`) and not a storage name
(`ticket-comments`): one resource has one name everywhere. A step that
addresses records by location, such as a call's
`PATCH: tickets/comments/$comment.id`, writes a path instead.

Example: `resource: TicketComment`

### Schema properties

Schema property names (field names): camelCase, everywhere you write one:
OpenAPI schemas, overlay additions and annotation keys.

Example: `ticketId`, `dueDate`, `resolvedAt`

### Field paths

To name a field, write `$`, then each property name from the root after a
dot, with `[*]` after each list. Each name is a valid CEL identifier. That's
RFC 9535 JSONPath limited to those segments, so any JSONPath library reads
it, and CEL reads `$.ticket.priority` as `ticket.priority`.

Example: `$.ticket.comments[*].author.email`

Annotation keys and rules input paths use another form, with no `$` and `[]` for `[*]` (`ticket.comments[].body`). Write that
form there, and field paths everywhere else.

Not field paths: the name of a fact, a value a ruleset works out
([Rules Guide](../guides/rules-guide.md#facts)), which is a CEL name
(`freeShipping`), and a search field, which is a name in the
[search syntax](resources.md#search-syntax) (`author.email`).

### Files

File names: kebab-case.

Example: `tickets-openapi.yaml`, `tickets-state-machine.yaml`

### Domains

Domains: kebab-case; a domain is a URL and file name segment.

Example: `tickets`, `decision-support`

### Action IDs

State machine action ids: kebab-case; each becomes an RPC path segment.

Example: `request-review` → `POST /tickets/{ticketId}/request-review`,
operation `requestReviewTicket`

### Registry types

Registry types: kebab-case. A registry file gives its type in its `type:`
field, and its file name ends with it.

Example: `tickets-registry-ticket-categories.yaml` has
`type: ticket-categories`

A reference to one is written as declared:
`x-enum-source: {registry: ticket-categories}`

### Values

Values: snake_case. That covers enum values, state ids, SLA type ids and
registry entry ids.

Example: `in_progress`, `waiting_on_customer`, `first_response_deadline`

The registry schema also accepts kebab-case entry ids; write new ones in
snake_case.

### Event types

CloudEvents types: `{domain}.{resource}.{event}`.

Example: `tickets.ticket_comment.created`

The domain as it is declared (kebab-case, as everywhere else); the resource
as its schema is named, in snake_case (`TicketComment` → `ticket_comment`);
the event in snake_case (`created`, `paused`, `approval_needed`). An event is
always named for the resource that sends it. The type is the same in every
deployment; which deployment sent one is its `source`
([Type naming](events.md#type-naming)).

### State machine names

Use these rules to name a machine's actions, the states they lead to, and
the events they send, in any machine.

#### Rules

- Name an action for what happens, as an imperative verb, in kebab-case
  ([Action IDs](#action-ids)): `start`, `pause`, `process-suggestions`.
- An action that changes the state leads to the state of the same word,
  and sends the event named for the state it enters: `pause` leads to
  `paused` and sends `paused`; `stop` leads to `stopping` and sends
  `stopping`. A developer who knows one knows the others, and the event and
  the state can't disagree.
- An action that doesn't change the state sends an event named for what
  happened, in the past tense.
- Take a state's name from a standard where one names the same thing, such
  as WebRTC's for a connection's states, and keep it where it agrees with
  the action; where it doesn't, use the word that agrees.
- A resource's created event is generated and always named `created`, so
  name a machine's initial state `created` when nothing else fits better.

#### Example

```text
The transcription session: pause → paused, stop → stopping, each sending
the event of its state's name; start → connecting, since starting
connects. Its adapter publishes connected and ended, and the session
follows them to connected and closed.
```

### Domain names

Use these rules to name a new domain (its `x-domain` and package), or a
resource in one. The name is in every path and event type, so it's costly
to change.

#### Rules

- Name a domain for the model it owns: its records and the words it uses
  for them. Not for its first user, the product behind it, or how it
  works. Transcription, not call-transcripts; decision-support, not
  suggestions. Name it for what it is, not how it works: using AI is how
  something works, not what it is.
- Check that someone with another purpose, who has never heard of the
  first user, would recognize the name as what they need. A
  word from the first user's world, such as support call or customer,
  belongs to that user's domain.
- Put a use in the domain of whoever uses it, not in the shared one: a
  support call's transcript is the support desk's use of transcription.
- Name a resource plainly, never prefixed with its domain: `Session` in
  transcription, not `TranscriptionSession`.
- Write out one path, `/domain/collection`, and one event type,
  `domain.resource.event`. When a word repeats, rename the resource, not
  the domain.
- Before naming a domain for a product or a service, check whether it
  produces another domain's records. If so, it's that domain's
  [adapter](../patterns/adapter.md): a model behind decision support's
  adapter, not a domain of its own.

#### Example

```text
transcription owns Transcript and Session (/transcription/sessions,
transcription.session.paused); decision-support owns Suggestion
(/decision-support/suggestions), and an assistant proposing them is a
model behind its adapter.
```

## Authoring style

### Examples over prose

Usage examples communicate intent faster than long descriptions.

Add a comment block with a usage example above each type definition that
has non-obvious structure or multiple valid forms, directly above the
definition it illustrates, not inside it. Trim the prose once the example
makes the point.

### Omit defaults

Don't write OpenAPI fields whose values are already the default. It keeps
specs short and consistent. Defaults to leave out:

- `style: form` (the default for query parameters)
- `explode: true` (the default for `style: form`)
- `required: false` (the default for parameters)

### Schema titles

Give every named schema in a `$defs` block a `title` equal to its key. Code
generators, data model diagrams and documentation tools use the title as
the type's name; without it, they show `{ type: object }` instead.
Validation warns about a named schema without one (`schema-title-missing`).

#### Example

```yaml
$defs:
  TicketComment:
    title: TicketComment
    type: object
    properties:
      ...
```

### Schema locations

Define a resource's schemas in its OpenAPI document's
`components/schemas`, as `blueprint-scaffold domain` and
`blueprint-scaffold resource` write them:

- `{Resource}Writable`: the fields a client can set. No `id`,
  `createdAt`, `updatedAt` or other server-managed field.
- `{Resource}`: `allOf` the writable schema and the server-managed fields
  (`id`, `createdAt`, `updatedAt`, each `readOnly`). Endpoints return it.
- `{Resource}Create`: `allOf` the writable schema, the framework's `NewId`,
  which lets a caller choose the new record's id, and the fields a create
  requires.
- `{Resource}Update`: `allOf` the writable schema and `minProperties: 1`.
- `{Resource}List`: the list envelope, `items` of the resource, with
  `total`, `limit`, `offset` and `hasNext`.

Keep the server-managed fields out of the writable schema. They're API
mechanics, set by the server, not domain knowledge, and keeping them out
lets the create and update schemas extend the writable schema without
inheriting read-only fields. See
[Schema variants](resources.md#schema-variants).

Define a schema several documents or packages use, such as a value type
with no foreign keys to any one domain, in a JSON Schema file of its own,
with `$schema`, an `$id` giving its URL, and a `$defs` map, as the
framework's [defs/](../../base-contracts/defs) files are written. Refer to
it by URL. Before sharing one between domains, check that it belongs to
none of them ([Share schemas](contract-files.md#share-schemas)).

#### Example

```yaml
# tickets-openapi.yaml, components/schemas
TicketWritable:                # client-writable fields only
  type: object
  properties:
    name: { type: string, minLength: 1, maxLength: 200 }
    description: { type: string, maxLength: 1000 }

Ticket:                        # what endpoints return
  unevaluatedProperties: false
  required: [id, name, createdAt, updatedAt]
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - type: object
      properties:
        id: { type: string, format: uuid, readOnly: true }
        createdAt: { type: string, format: date-time, readOnly: true }
        updatedAt: { type: string, format: date-time, readOnly: true }

TicketCreate:                  # POST body
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - $ref: "https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/NewId"
    - type: object
      required: [name]

TicketUpdate:                  # PATCH body
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - type: object
      minProperties: 1
```
