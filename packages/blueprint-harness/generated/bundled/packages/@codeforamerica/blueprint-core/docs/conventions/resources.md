---
description: "How to shape a domain's REST resources: info fields, create, read, update, delete and list endpoints, search, sub-resources, schemas, references between records, and resources seeded from config."
---

# REST Resource Patterns

A resource is a kind of record a domain keeps, such as a ticket in a
`tickets` domain. Follow these rules when you write a domain's OpenAPI
document. `blueprint-scaffold domain` and `blueprint-scaffold resource` write
a resource that already follows them, and `blueprint-validate` reports a
break by the rule name given here. Name things as
[Naming](naming.md) says, and place files as
[Contract files](contract-files.md) says.

The framework's shared components are at
`https://contracts.codeforamerica.org/core/components/`, among them
`parameters.yaml`, `responses.yaml`, `headers.yaml` and `pagination.yaml`.
Refer to them with `$ref`, as the examples here do.

## Required info fields

- `title` and `version`, as OpenAPI requires.
- `x-domain`: the domain the API belongs to. Validation reports a document
  without one (`missing-domain`). See [x-domain](extensions.md#x-domain).
- `x-status` (optional): `planned`, `alpha`, `beta`, `stable` or
  `deprecated`. `blueprint-scaffold domain` writes `alpha`. A document whose
  `info.x-status` is `deprecated` is skipped by the tools: it isn't built,
  validated or served. See [x-status](extensions.md#x-status).

## CRUD operations

Give each resource these operations, named as [Naming](naming.md#operation-ids)
says: a letter, then letters and digits, the first lower case
(`operation-id-camel-case`). An action that moves a record between states,
such as `POST /tickets/{ticketId}/resolve`, is generated from the state
machine; see [RPC endpoints](rpc.md#rpc-endpoints).

### Create

`POST /tickets`, named `createTicket`.

- Take a request body (`post-request-body`), with the `TicketCreate` schema.
- Answer `201` with the new record (`post-201-response`), and a `Location`
  header with its URL (`post-location-header`, a warning).
- Declare `400`, `422` and `500`, and `409` where a create can conflict:
  the mock server answers `409` when a caller chooses an id another record
  has, or when the record repeats another by one of its
  [x-unique-keys](extensions.md#x-unique-keys). `blueprint-scaffold`
  declares `409` on every create it writes, since its creates take `NewId`.

Let a caller choose the new record's id by adding the framework's `NewId` to
the create schema, as `blueprint-scaffold` does:
`https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/NewId`.
Without an id, the server sets one. Without `NewId` in the schema, an `id` in
the body is refused with `422`, since `id` is read-only.

### Read

`GET /tickets/{ticketId}`, named `getTicket`. Answer `200` with the record,
and declare `404` (`get-single-404`) and `500`.

### List

`GET /tickets`, named `listTickets`. See [List endpoints](#list-endpoints).

### Update

`PATCH /tickets/{ticketId}`, named `updateTicket`.

- Take a request body (`patch-request-body`), with the `TicketUpdate`
  schema: only the fields that change.
- Answer `200` with the updated record (`patch-200-response`).
- Declare `400`, `404`, `422` and `500`.
- Never take a field the record marks `readOnly` (`update-takes-read-only-field`):
  the server sets it. A state machine changes such a field through an
  action.

### Delete

`DELETE /tickets/{ticketId}`, named `deleteTicket`. Answer `204` with no
body (`delete-204-response`), and declare `404` and `500`. The mock server
refuses a delete with `409` while another record names this one, unless that
reference says `onDelete: cascade`; see
[References between records](#references-between-records).

### Shared error responses

Refer to the shared responses in `responses.yaml` rather than writing your
own. Validation warns when a `400`, `404` or `500` isn't a `$ref`
(`shared-400-response`, `shared-404-response`, `shared-500-response`).

- `BadRequest` (400)
- `Unauthorized` (401)
- `Forbidden` (403)
- `NotFound` (404)
- `Conflict` (409)
- `UnsupportedMediaType` (415)
- `UnprocessableEntity` (422)
- `IdempotencyKeyReused` (422)
- `InternalError` (500)

Each lists the codes it can carry. An error response of your own, with its
own description, refers to the shared `Error` and narrows its `code` the
same way:

```yaml
"410":
  description: The file was destroyed.
  content:
    application/problem+json:
      schema:
        allOf:
          - $ref: "https://contracts.codeforamerica.org/core/components/responses.yaml#/Error"
          - properties:
              code: {enum: [GONE]}   # the codes this response can carry
```

```yaml
responses:
  '404':
    $ref: "https://contracts.codeforamerica.org/core/components/responses.yaml#/NotFound"
```

Each has the shared `Error` body; see [Errors](http.md#errors).

## List endpoints

Give every list endpoint the shared `q`, `limit` and `offset` parameters:

```yaml
parameters:
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/SearchQueryParam"
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/LimitParam"
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/OffsetParam"
```

Validation reports a list endpoint missing one (`list-endpoint-search-param`,
`list-endpoint-limit-param`, `list-endpoint-offset-param`). `limit` is 1 to
100, 25 by default; `offset` is 0 by default.

Answer `200` (`list-endpoint-200-response`) with a JSON schema
(`list-endpoint-response-schema`) named `{Resource}List`, such as
`TicketList`, with these properties:

- `items`: an array of the records (`list-endpoint-items-array`).
- `total`: how many records match.
- `limit` and `offset`: the values used.
- `hasNext`: whether more records follow. Validation warns when it's missing.

Validation reports a missing `items`, `total`, `limit` or `offset`. Declare
the paging fields in the list schema, as `blueprint-scaffold` does, or
compose the shared `Pagination` component with `allOf`:

```yaml
TicketList:
  allOf:
    - $ref: "https://contracts.codeforamerica.org/core/components/pagination.yaml#/Pagination"
    - type: object
      required: [items]
      properties:
        items:
          type: array
          items:
            $ref: "#/components/schemas/Ticket"
```

To let clients sort a list, see [Sorting](http.md#sorting).

## Search syntax

The `q` parameter takes conditions in `field:value` form. Conditions
separated by spaces must all match.

| Pattern | Matches | Example |
| --- | --- | --- |
| `term` | Any text field equals the term | `printer` |
| `*term*` | Any text field contains it | `*print*` |
| `term*` | Any text field starts with it | `print*` |
| `*term` | Any text field ends with it | `*jam` |
| `field:value` | Field equals value | `status:open` |
| `field:*value*` | Field contains value | `name:*printer*` |
| `field:value*` | Field starts with value | `name:printer*` |
| `field:*value` | Field ends with value | `email:*@example.com` |
| `field:"value"` | A value with spaces, in double or single quotes | `name:"printer jam"` |
| `field:>value` | Greater than | `priority:>2` |
| `field:>=value` | Greater than or equal | `priority:>=2` |
| `field:<value` | Less than | `createdAt:<2026-01-01` |
| `field:<=value` | Less than or equal | `createdAt:<=2026-01-01` |
| `field:val1,val2` | Any of the values | `status:open,resolved` |
| `-field:value` | Not this value | `-status:resolved` |
| `field:*` | Field has a value | `assigneeId:*` |
| `-field:*` | Field has no value | `-assigneeId:*` |
| `field.nested:value` | A nested field, with dots | `requester.email:*@example.com` |

**Case.** An exact match on a field (`field:value`) compares case as
written. Every other text match ignores case: full-text terms, and contains,
starts with and ends with on a field.

**Lists.** A condition on a list matches when any item matches, both for a
list of values (`labels:urgent`) and for a list of objects anywhere along a
dotted path (`comments.authorId:abc`, any comment by that author). Each
condition is checked on its own: `comments.authorId:abc comments.internal:true`
matches when some comment is by that author and some comment, not
necessarily the same one, is internal. `q` can't require the same item.

## Sub-resource paths

### Collection sub-resource

A child resource that belongs to one parent sits under the parent's item
path, with the same operations and rules as a top-level resource:

```text
GET    /tickets/{ticketId}/comments
POST   /tickets/{ticketId}/comments
GET    /tickets/{ticketId}/comments/{commentId}
PATCH  /tickets/{ticketId}/comments/{commentId}
DELETE /tickets/{ticketId}/comments/{commentId}
```

The list takes `q`, `limit` and `offset` and answers with the same list
shape. The create answers `201` with a `Location` header.

Write the create's request schema for what the client sends. The parent's id
comes from the path: the mock server checks the body as sent, then adds every
path parameter to the stored record, so a comment keeps its `ticketId`
however deeply it's nested. The request schema may be closed and doesn't
need to declare the path parameters. The mock server answers `404` when the
parent doesn't exist.

Declare the parent's id field on the child's schema, the one its endpoints
return: a `Comment` under `/tickets/{ticketId}/comments` has a `ticketId`,
marked `readOnly`, since the path sets it. Like any field that holds
another record's id, it declares the record it names with
[x-relationship](#references-between-records). A
[composition](../concepts/resource-composition.md#joining-records-bind)
finds a parent's children by that field, and validation reports a
composition whose `bind` names a field the child's schema doesn't have.

```yaml
Comment:
  type: object
  properties:
    id:
      type: string
      format: uuid
      readOnly: true
    ticketId:
      type: string
      format: uuid
      readOnly: true
      x-relationship:
        resource: Ticket
    body:
      type: string
```

Add a top-level collection as well only when clients need to query children
across parents.

When the server creates a collection's entries rather than the client, let
clients read the list and change entries by id with `PATCH`. Don't add an
endpoint that creates or updates by a key the client works out.

### Singleton sub-resource

Use a singleton when a parent has exactly one of a child: the path has no id
of its own, and the parent's id identifies the child.

```text
GET   /tickets/{ticketId}/resolution
PATCH /tickets/{ticketId}/resolution
```

Give it `GET` and `PATCH` only: no `POST`, no `DELETE`, and no item path
beneath it. `GET` answers with the record itself, not a list. The mock server
creates an empty record the first time one is read, and `PATCH` creates the
record if there is none yet.

### Editable composition

When a client changes several related records at once, declare a
composition with `compositeType: editable` instead of making the client send
one request per record. The build generates its `GET` and its `PATCH`; see
[editable](../patterns/composition.md#editable) in the Composition pattern
for its shape, its patch and its errors.

### Tagging

Give each sub-resource its own OpenAPI tag, a title-cased plural noun, not
the parent's: `/tickets/{ticketId}/comments` is tagged `Comments`, not
`Tickets`. Under the parent's tag, readers of the API reference can't see
that the sub-resource exists.

## Schema patterns

### Resource base fields

Give every resource these fields, all `readOnly`, set by the server:

- `id`: `type: string`, `format: uuid`.
- `createdAt`: `type: string`, `format: date-time`.
- `updatedAt`: `type: string`, `format: date-time`.

Write a date with no time as `format: date`.

### Schema variants

Write each resource as these schemas, in the document's
`components.schemas`:

- `{Resource}Writable`: only the fields a client can set. No `readOnly`
  fields, and no closing keyword: it's a base the others compose.
- `{Resource}`: the full record, read from the API. `allOf` the writable
  base and the server's fields, closed with `unevaluatedProperties: false`.
- `{Resource}Create`: the `POST` body. `allOf` the writable base, the
  required fields, and `NewId` when callers choose their own ids.
- `{Resource}Update`: the `PATCH` body. `allOf` the writable base with
  `minProperties: 1`, every field optional.
- `{Resource}List`: the list response; see [List endpoints](#list-endpoints).

```yaml
TicketWritable:
  type: object
  properties:
    name: { type: string, minLength: 1, maxLength: 200 }
    description: { type: string, maxLength: 1000 }

Ticket:
  unevaluatedProperties: false
  required: [id, name, createdAt, updatedAt]
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - type: object
      properties:
        id: { type: string, format: uuid, readOnly: true }
        createdAt: { type: string, format: date-time, readOnly: true }
        updatedAt: { type: string, format: date-time, readOnly: true }

TicketCreate:
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - $ref: "https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/NewId"
    - type: object
      required: [name]

TicketUpdate:
  allOf:
    - $ref: "#/components/schemas/TicketWritable"
    - type: object
      minProperties: 1
```

When a field needs a different schema on write than on read, give the write
schema in the writable base and override it in `{Resource}`.

A resource with a state machine has a `status` field in `{Resource}`, not the
writable base: `readOnly`, with its values taken from the machine's states by
`x-enum-source: { source: states[].id, machine: Ticket }`.
`blueprint-scaffold state-machine`, and `blueprint-scaffold domain` with
`--states`, add it.

### Closing composed schemas

Close a schema that composes with `allOf`, `oneOf` or `anyOf` with
`unevaluatedProperties: false`, never `additionalProperties: false`.
`additionalProperties` only sees the properties declared directly on the
schema, so it refuses every property that comes from a composed branch: a
`Ticket` closed that way would refuse its own `name`. Use
`additionalProperties: false` only on a schema that declares all its
properties itself, such as `{Resource}List`. A create schema that's closed
uses `unevaluatedProperties: false`, which counts the `id` from `NewId`.

### Enums

Give a field whose values are known, such as a status, a type or a
category, a fixed list of values, in request bodies, responses and event
data alike. Write the list as a `oneOf` of `const`, with a `description` on
each value saying what it means, rather than a bare `enum`: OpenAPI 3.1
supports it, and the Explorer and the generated clients show each meaning
beside its value.

```yaml
priority:
  type: string
  description: How soon the ticket needs attention.
  oneOf:
    - const: low
      description: Can wait until higher-priority work is done.
    - const: normal
      description: Handled in the usual order.
    - const: high
      description: Handled before anything else.
```

Don't make the field an open string so others can add values: a contract set
adds values with an [overlay](../guides/overlay-guide.md#add-to-an-array) on
the `oneOf`. When the values come from another contract, such as a state
machine's states or a registry, don't write them at all: use
[`x-enum-source`](extensions.md#x-enum-source).

### Type fields

When a resource's `type` field says what kind of record it is, especially
when it picks a `oneOf` variant, make it fixed once the record is created:
to change it, a client deletes the record and creates another.

- Leave `type` out of the base schema's `required`.
- For a resource with no variants, require `type` in the create schema.
- For a resource whose root is a `oneOf` with a `discriminator`, the
  variants already require it. Point the update schema at the shared base of
  the variants, not the `oneOf` root, so a `PATCH` doesn't have to send
  `type`.

### Child records as properties

When a child is part of what its parent is, with no life apart from it,
declare it as a typed array property on the parent's schema:

```yaml
TicketWritable:
  type: object
  properties:
    checklist:
      type: array
      items:
        $ref: "#/components/schemas/ChecklistItem"
```

When a child is a record of its own that names its parent, such as a comment
with a `ticketId`, give the parent no property for it. Only a declared
property gives a path from the parent to the child, such as
`ticket.checklist[].done`, for [annotations](../concepts/contract-metadata.md)
and other contracts to name; for a child that only names its parent, name
the child's own fields.

### Null and absent

Treat null and absent as different values. A property typed `string` can't
hold null; only `type: [string, "null"]` can. Sending null where the schema
doesn't accept it makes the body invalid, and breaks generated clients.
Validation refuses OpenAPI 3.0's `nullable` keyword (`nullable-keyword`).

- Leave out a property that has no value. Never fill one in as null.
- Send null only where the property's schema accepts null.
- On create, the mock server sets a required property that accepts null to
  null, and a required array to `[]`, and leaves out an optional property
  nobody gave.

#### Filled in by a state machine

A [state machine](../concepts/behavioral-contract-dsl.md) follows the same
rule, so a resource's schema decides what it sends. A
[value expression](../concepts/behavioral-contract-dsl.md#value-expressions)
in a call's request body, an `emit`'s data, an action's
`response.payload`, a `set:`, a ruleset's inputs or a procedure's `with:`:

- leaves its property out when it finds nothing, so a `PATCH` leaves that
  property as it was, and a `set:` sets nothing;
- sends null when it finds null, or is a literal null, unless the schema
  the value goes into doesn't accept null there; then it leaves the
  property out. That schema is the operation's request schema, the event's
  data schema, the action's `response.schema`, or the field on the
  machine's resource; where none is declared, null is sent. To clear a
  property, write a literal null where it accepts null.

A required property left out fails the schema, which names it. Data a
client wrote, such as a composition's patch or a stored call, is sent as
written.

A value that's looked up rather than filled in, such as a `where:` in a
[context binding](../concepts/behavioral-contract-dsl.md#context-bindings)
or a `forEach`, or a guard's field or value, isn't left out, since leaving
a condition out would match every record. In a binding, a missing field of
`$object` (the record the action acts on) finds no record, and a missing
field of `$this` (the current event or record) or of another binding
matches null. In a `forEach`, a missing `$request` (request body) field
skips the loop, and any other matches null.

### Reusable schemas

Use the framework's shared schemas rather than writing your own:

- `defs/identity.yaml`: `Name` and `DateOfBirth`.
- `defs/enums.yaml`: `Language` (a BCP 47 tag), `Frequency`, and
  `ConfigSource`.
- `defs/operations.yaml`: `NewId`.

Refer to them by URL, such as
`https://contracts.codeforamerica.org/core/defs/identity.yaml#/$defs/Name`.

## References between records

Name a field that holds another record's id `{name}Id`, with
`format: uuid`, and declare the record it names with `x-relationship`:

```yaml
assigneeId:
  type: string
  format: uuid
  x-relationship:
    resource: Agent
```

- Validation reports a uuid field ending in `Id` without `x-relationship`,
  `readOnly` ones included (`fk-x-relationship-required`). Only a field
  marked `x-derived` is exempt.
- Name the resource by the schema its endpoints return, as
  [Resource references](naming.md#resource-references) says. For a resource
  in another domain, add `domain:`. Validation warns when the resource isn't
  in the field's own domain and no `domain:` is given
  (`fk-x-relationship-missing-domain`).
- Use `resource: External` for an id of a record outside the contracts. No
  seed data is generated for it, and the mock server doesn't look it up.
- Use `resource: Polymorphic` for an id whose resource is given by a type
  field beside it, such as `subjectId` with `subjectType`. Name the type
  field with `discriminator.propertyName`, and make it an enum. Each value
  names a resource in the same domain by its name in snake_case
  (`checklist_item` is `ChecklistItem`); for any other value, add a
  `discriminator.mapping` entry: `{ resource, domain }`, or `External`.
- Add `onDelete: cascade` when deleting the named record should delete this
  one. Without it, the mock server refuses to delete a record while another
  names it (`409`). `cascade` is the only value (`fk-on-delete-unknown`).

The mock server refuses a create or update whose reference names no record,
with `422`. Set how references are written in the built contracts, such as
adding the related record beside the id, with `relationships.style` in the
set's [settings](../guides/contract-sets.md#settings), or per field with
`style`. See [x-relationship](extensions.md#x-relationship) for every field.

```yaml
subjectId:
  type: string
  format: uuid
  x-relationship:
    resource: Polymorphic
    discriminator:
      propertyName: subjectType
      mapping:
        account: { resource: Account, domain: accounts }
        outside_record: External
```

## Config-managed resources

Some collections hold both records every deployment starts with, from a
`*-config.yaml` file, and records created through the API. Each record's
`source` field says which, so a client knows a seeded record can't be
deleted, and can hide its delete button, without trying the delete first.

### Catalog

Every key of a config file other than its envelope (`$schema` and
`domain`) is a catalog, and names the resource its entries are. The
resource is found by name among the OpenAPI documents of the config's
domain, never by the catalog's key or a collection name. Validation reports
a key in any other shape (`not-a-catalog`), and a resource no API of the
domain serves (`unknown-config-resource`).

```yaml
domain: tickets
categories:
  resource: Category
  entries:
    - id: ae5ed10f-657d-55f3-b53c-b381ec583a1e
      name: hardware
```

### Source field

Give every resource a catalog seeds a `source` field, beside `id`,
`createdAt` and `updatedAt`, referring to the shared `ConfigSource` enum.
Validation reports one without it (`config-resource-without-source`).

```yaml
Category:
  type: object
  required: [id, name, source, createdAt, updatedAt]
  properties:
    source:
      $ref: "https://contracts.codeforamerica.org/core/defs/enums.yaml#/$defs/ConfigSource"
```

- `system`: seeded from the config file. It can be changed through the API
  where the API allows it, but not deleted.
- `user`: created through the API, and deletable where the API allows it.

### Deploying

A deploy seeds only the entries not already there. It never overwrites or
removes a record. A seeded record can be changed through the API, and that
change, with its update event, has to last: if a deploy reset seeded records
to the file, an edit would vanish while the event history still showed it.
So after the first deploy, changing an entry in the file has no effect on a
running system; change it through the API, or with a data migration.

### On the mock server

- Config entries are inserted with `source: system` into the collection of
  the resource the catalog names, unless a record with that id is already
  there.
- A `POST` to a collection a catalog seeds sets `source: user`.
- A `DELETE` of a seeded record is refused with `409` and the code
  `CONFIG_MANAGED`.
- `POST /mock/reset` empties the store and seeds the catalogs again,
  discarding changes made through the API. That's how the mock starts over,
  not how a deploy behaves.

## Not built yet

- Other paging styles: `pagination.style` values `cursor`, `page` and
  `links`. The build refuses them.
- Other search styles: `search.style` values `filtered` and `post-search`.
  The build refuses them; use `simple`, the `q` syntax above.
- Other reference styles: `relationships.style` values `include`, which
  would send each related record once, in an `included` list beside the
  response's own records, as JSON:API does, and `embed`, which would always
  put the related records inside the response. The build refuses them.
