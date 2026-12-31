---
description: "Add a domain's API, add resources and fields to it, and check it against the conventions."
---

# Creating APIs

A [domain](../concepts/domains.md)'s API is an
[OpenAPI](https://www.openapis.org/) document, the format most REST APIs are
described in, named `DOMAIN-openapi.yaml` and kept in a folder its contract
set lists in [`sources`](contract-sets.md#settings). A `tickets` domain's
API, for example, lets apps create, read, update and list tickets. Start it
with `blueprint-scaffold` instead of writing it by hand: the scaffold writes
resources that already follow the [resource conventions](../conventions/resources.md),
the rules for shaping an API's records and requests, so you add only what's
yours.

The examples use a `tickets` domain like the one in
[Getting Started: Building a New Domain](../getting-started/new-domain-builders.md),
and the commands run from the project's folder, the one with its
`blueprint.yaml`. If you followed Getting Started, `tickets` and its `Ticket`
already exist: skip [Add a domain](#add-a-domain), or try it with another
name. Run `npx blueprint-scaffold --help` for everything the scaffold does.

## Add a domain

A resource is a kind of record the domain keeps, here a `Ticket`:

```bash
npx blueprint-scaffold domain tickets --resource Ticket
# add --states open,resolved to give Ticket a state machine too (see Add states and actions)
```

```
contracts/
  tickets-openapi.yaml     # the API: create, read, update, delete and list tickets, the ticket's
                           # schemas, one example, and info fields, x-domain among them
  scenarios/
    tickets.arazzo.yaml    # a scenario that creates a ticket and reads it back
docs/
  tickets.md               # a page about the domain, with sections to fill in
```

Every API must name its domain in `x-domain`
([Required info fields](../conventions/resources.md#required-info-fields));
see [Scenarios](../concepts/scenarios.md) for the scenario. You don't write
the API's server address, the events it sends when a record is created,
updated or deleted, or an event log: the build adds the address and an
events [AsyncAPI](https://www.asyncapi.com/) document beside each API, and
every contract set has the [platform](../platform.md), which keeps the log.

## Add a resource

1. Add the resource to the domain's API:

   ```bash
   npx blueprint-scaffold resource Comment --domain tickets
   # adds create, read, update, delete and list at /comments and /comments/{commentId},
   # its schemas, an example and a Comments tag; the rest of the file stays as you wrote it, comments included
   ```

1. When each comment belongs to one ticket, make it a
   [sub-resource](../conventions/resources.md#sub-resource-paths): move its
   paths under the ticket's, and say which ticket each comment belongs to:

   ```yaml
   # contracts/tickets-openapi.yaml
   paths:
     /tickets/{ticketId}/comments:                  # was /comments
       parameters:
         - $ref: "#/components/parameters/TicketIdParam"
       get:
         # ...as the scaffold wrote it
     /tickets/{ticketId}/comments/{commentId}:      # was /comments/{commentId}
       parameters:
         - $ref: "#/components/parameters/TicketIdParam"
         - $ref: "#/components/parameters/CommentIdParam"
   components:
     schemas:
       Comment:                   # the record the endpoints return; only what changes is shown
         allOf:
           - $ref: "#/components/schemas/CommentWritable"
           - type: object
             properties:
               ticketId:          # not in CommentCreate: the mock server takes it from the path and stores it
                 type: string
                 format: uuid
                 readOnly: true   # declared here so a composition can find a ticket's comments by it
                 x-relationship:
                   resource: Ticket
               # ...id, createdAt and the rest, as the scaffold wrote them
   ```

   See [Collection sub-resource](../conventions/resources.md#collection-sub-resource).

## Add fields

Each resource has a family of schemas, all built on one writable base, so a
field a client sets goes in `TicketWritable` and every schema that needs it
has it:

```yaml
# contracts/tickets-openapi.yaml, under components.schemas
TicketWritable:              # the fields a client can set
  type: object
  properties:
    name: { type: string, minLength: 1, maxLength: 200 }
    description: { type: string, maxLength: 1000 }
    priority:                # known values: an enum
      type: string
      enum: [low, normal, high]
    assigneeId:              # another record's id: named for it, ending in Id
      type: string
      format: uuid
      x-relationship:        # says what it names: a resource's schema in the contracts, such as Ticket,
        resource: External   # or External for a record kept outside them, such as a person in a sign-in system

# Ticket:        the full record: TicketWritable plus what the server sets, such as id, createdAt
#                and updatedAt, each readOnly. A field the server sets goes here.
# TicketCreate:  a create's body. List a field in its required to require it on create.
# TicketUpdate:  an update's body.
# TicketList:    a page of tickets, as a list returns it.
```

For a name or a date of birth, use the framework's
[reusable schemas](../conventions/resources.md#reusable-schemas). Then change
`TicketExample1` to match: examples are documentation, the API reference shows
them, and validation reports one that doesn't match its schema
(`invalid-example`).

See [Enums](../conventions/resources.md#enums),
[References between records](../conventions/resources.md#references-between-records),
[Schema variants](../conventions/resources.md#schema-variants) for the full
pattern, and [Naming](../conventions/naming.md) for how to name fields, paths
and schemas.

## Add states and actions

When a resource goes through steps, give it a state machine. In Getting
Started, `Ticket` got one from `--states`, so here the comments get one, since
a comment can be hidden.

1. Add the machine:

   ```bash
   npx blueprint-scaffold state-machine Comment --domain tickets --states visible,hidden
   # adds it to contracts/tickets-state-machine.yaml, and gives Comment a read-only status field whose values are the states
   ```

1. Write the actions that move a comment between states, after the machine's
   `initialState`:

   ```yaml
   # contracts/tickets-state-machine.yaml
   machines:
     # ...Ticket's machine
     - object: Comment
       states:
         - id: visible
         - id: hidden
       initialState: visible     # where each comment starts
       actions:                  # yours to write: the scaffold doesn't write actions
         - id: hide              # the build makes it POST /tickets/{ticketId}/comments/{commentId}/hide, named hideComment
           description: Hide the comment.
           transition: {from: visible, to: hidden}
   ```

See [Add actions and an event](../getting-started/new-domain-builders.md#3-add-actions-and-an-event)
and the [behavioral contract DSL](../concepts/behavioral-contract-dsl.md).

## Check it

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build   # reports what's wrong as it builds
npx blueprint-validate --spec=./build                        # checks the result again; --brief prints the counts only
```

Each finding names its rule and where it is. An `assigneeId` without its
`x-relationship`, for example, breaks two rules:

```
error   id-without-relationship (at /components/schemas/TicketWritable/properties/assigneeId):
  "assigneeId" holds a uuid but declares no x-relationship, ...
error   fk-x-relationship-required (at /components/schemas/TicketWritable/properties/assigneeId):
  Schema "TicketWritable": "assigneeId" is a UUID FK field and must declare x-relationship, ...
```

The [resource conventions](../conventions/resources.md) give the rule name
beside each rule. See [Validation](../concepts/validation.md) for every check.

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
