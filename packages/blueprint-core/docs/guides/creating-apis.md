---
description: "Add a domain's API, add resources and fields to it, and check it against the conventions."
---

# Creating APIs

A [domain](../concepts/domains.md)'s API is an
[OpenAPI](https://www.openapis.org/) document named `DOMAIN-openapi.yaml`, in
one of the folders its contract set lists in [`sources`](contract-sets.md#sources).
This guide adds one and changes it with `blueprint-scaffold`, which writes
resources that already follow the [resource conventions](../conventions/resources.md),
the rules for shaping an API's records and requests. The examples use a
`tickets` domain like the one in
[Getting Started: Building a New Domain](../getting-started/new-domain-builders.md),
and the commands run from the project's folder, the one with its
`blueprint.yaml`. Run `npx blueprint-scaffold --help` for everything the
scaffold does.

If you followed Getting Started, `tickets` and its `Ticket` already exist:
skip [Add a domain](#add-a-domain), or try it with another name, and start
at [Add a resource](#add-a-resource).

## Add a domain

```bash
npx blueprint-scaffold domain tickets --resource Ticket
```

A resource is a kind of record the domain keeps, here a `Ticket`. This
writes:

- `contracts/tickets-openapi.yaml`: the API, with requests to create, read,
  update, delete and list tickets, the ticket's schemas and one example, and
  its `info` fields, including `x-domain`, the domain every API must name
  ([Required info fields](../conventions/resources.md#required-info-fields)).
- `contracts/scenarios/tickets.arazzo.yaml`: a
  [scenario](../concepts/scenarios.md) that creates a ticket and reads it
  back.
- `docs/tickets-architecture.md`: a page about the domain, with sections to
  fill in.

Add `--states open,resolved` to give the resource a
[state machine](#add-states-and-actions) too.

You don't write the API's server address, the events it sends when a record
is created, updated or deleted, or an event log: the build adds the address
and an events [AsyncAPI](https://www.asyncapi.com/) document beside each API,
and every contract set has the [platform](../concepts/platform.md), which
keeps the log.

## Add a resource

```bash
npx blueprint-scaffold resource Comment --domain tickets
```

This adds to `tickets-openapi.yaml` the comment's create, read, update,
delete and list requests at `/comments` and `/comments/{commentId}`, its
schemas, an example and a `Comments` tag. The rest of the file stays as you
wrote it, comments included.

When each comment belongs to one ticket, make it a
[sub-resource](../conventions/resources.md#sub-resource-paths): move its
paths under the ticket's, and add the ticket's id parameter to each:

```yaml
paths:
  /tickets/{ticketId}/comments:
    parameters:
      - $ref: "#/components/parameters/TicketIdParam"
    get:
      # ...as the scaffold wrote it
  /tickets/{ticketId}/comments/{commentId}:
    parameters:
      - $ref: "#/components/parameters/TicketIdParam"
      - $ref: "#/components/parameters/CommentIdParam"
```

The comment's create schema doesn't need a `ticketId`: the mock server takes
it from the path and adds it to the stored record. Declare it on `Comment`,
the record the endpoints return, as a `readOnly` field, so a composition can
find a ticket's comments by it; see
[Collection sub-resource](../conventions/resources.md#collection-sub-resource).

## Add fields

Each resource has a family of schemas, all built on one writable base:

- `TicketWritable`: the fields a client can set.
- `Ticket`: the full record, the writable base plus the fields the server
  sets, such as `id`, `createdAt` and `updatedAt`.
- `TicketCreate` and `TicketUpdate`: the bodies of a create and an update.
- `TicketList`: a page of tickets, as a list returns it.

So add a field a client sets to `TicketWritable`, and every schema that
needs it has it:

```yaml
TicketWritable:
  type: object
  properties:
    name: { type: string, minLength: 1, maxLength: 200 }
    description: { type: string, maxLength: 1000 }
    priority:
      type: string
      enum: [low, normal, high]
    assigneeId:
      type: string
      format: uuid
      x-relationship:
        resource: External
```

- To require a field on create, add it to `required` in `TicketCreate`. A
  field the server sets goes in `Ticket`, marked `readOnly`.
- A field with known values is an `enum`
  ([Enums](../conventions/resources.md#enums)).
- A field that holds another record's id is named for it, ends in `Id`, and
  says what it names with `x-relationship`
  ([References between records](../conventions/resources.md#references-between-records)):
  the schema of a resource in the contracts, or, as here, `External` for a
  record kept outside them, such as a person in a sign-in system.
- For a name or a date of birth, use the framework's shared schemas
  ([Reusable schemas](../conventions/resources.md#reusable-schemas)).

Change `TicketExample1` to match. Examples are documentation: the API
reference shows them, and validation reports one that doesn't match its
schema (`invalid-example`). See [Schema variants](../conventions/resources.md#schema-variants)
for the full pattern, and [Naming](../conventions/naming.md) for how to name
fields, paths and schemas.

## Add states and actions

When a resource goes through steps, give it a state machine. In Getting
Started, `Ticket` got one from `--states`, so here the comments get one, since
a comment can be hidden:

```bash
npx blueprint-scaffold state-machine Comment --domain tickets --states visible,hidden
```

This adds the machine to `contracts/tickets-state-machine.yaml`, starting
each comment in `visible`, and gives `Comment` a read-only `status` field
whose values are the states. Write the actions that move a comment between
states yourself, under the machine's `initialState`:

```yaml
    actions:
      - id: hide
        description: Hide the comment.
        transition: {from: visible, to: hidden}
```

The build turns each into a request, here
`POST /tickets/{ticketId}/comments/{commentId}/hide`, named `hideComment`. See
[Add actions and an event](../getting-started/new-domain-builders.md#3-add-actions-and-an-event)
and the [behavioral contract DSL](../concepts/behavioral-contract-dsl.md).

## Check it

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-validate --spec=./build
```

The build reports what's wrong as it builds, and `blueprint-validate` checks
the result again. Each finding names its rule and where it is. An
`assigneeId` without its `x-relationship`, for example, breaks two rules:

```
error   id-without-relationship (at /components/schemas/TicketWritable/properties/assigneeId):
  "assigneeId" holds a uuid but declares no x-relationship, ...
error   fk-x-relationship-required (at /components/schemas/TicketWritable/properties/assigneeId):
  Schema "TicketWritable": "assigneeId" is a UUID FK field and must declare x-relationship, ...
```

The [resource conventions](../conventions/resources.md) give the rule name
beside each rule. `--brief` prints the counts only. See
[Validation](../../../blueprint-cli/docs/validation.md) for every check.

## The conventions an API follows

- [Naming](../conventions/naming.md): files, paths, parameters, operations,
  schemas and fields.
- [REST resource patterns](../conventions/resources.md): requests and
  responses, lists and search, sub-resources, schemas and references.
- [HTTP](../conventions/http.md): errors, idempotency, sorting, and which
  changes to an API break its clients
  ([Changing an API](../conventions/http.md#changing-an-api)).
- [RPC & Behavioral Contracts](../conventions/rpc.md): actions, the requests
  that move a record between states, and their steps.
- [Extensions](../conventions/extensions.md): the `x-` fields the framework
  reads.
- [Contract files](../conventions/contract-files.md): where each file goes
  and what it's named.
