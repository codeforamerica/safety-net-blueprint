---
description: "One endpoint, declared rather than written, that puts several of a domain's resources together into the shape a screen, an export or another domain needs."
---

# Resource Composition

A composition is a [resource](contracts.md) made from several of a
[domain](domains.md)'s other resources, served at one endpoint, so a client
can read them, or change them, as one. It's declared in a contract file
rather than written as a handler: the build adds its endpoint to the domain's
API, and a generic runtime puts the response together.

Use one when a client needs several related resources together, such as a
support ticket with its comments and attachments, and would otherwise make a
call for each and join them itself; or when another domain needs this
domain's data put together in a way its resources don't give
([reading another domain's data](inter-domain-communication.md#reading-another-domains-data)).
Don't use one when a single resource already gives the client what it needs.
The rules for choosing and writing one are in the
[composition pattern](../patterns/composition.md).

## Why declare it

The usual ways to give a client data from several resources are a handler
written for each client, a Backend-for-Frontend (BFF) service per client, or
leaving the client to make several calls. A composition applies GraphQL's
main idea on the server instead: a generic runtime works from a declaration
rather than a handler per query. Where GraphQL lets a client choose its query
when it asks, a composition fixes the query in the contract, so each client
gets one response shaped for it, without a BFF to build and maintain, and the
contract and the assembly can't drift apart.

A composition has three parts:

1. **The declaration**, in a `{domain}-compositions.yaml` file beside the
   domain's OpenAPI document: which resources it puts together, how they're
   joined and filtered, which fields it includes, where it's served, and, for
   one type, what progress it keeps.
2. **The build**, which adds the composition's endpoints and schemas to the
   OpenAPI document that declares its root resource, and links to it from
   that resource when asked to.
3. **The runtime**, which answers the endpoint by reading the records the
   declaration names. The [mock server](../../../blueprint-mock-server/docs/mock-server.md)
   is the reference implementation; a production system provides its own.

## The three types

`compositeType` chooses what a composition is:

- **`view`**, the default: records put together to read, at one endpoint.
  Clients change the records at their own endpoints, which the view can link
  to.
- **`sectionView`**: named sections, each backed by its own resource and
  served at its own endpoint, with an index that links to them, for a screen
  someone steps through section by section. It can keep progress per section.
- **`editable`**: the records that change together, read as one document and
  changed with one JSON Patch, all or nothing.

## The declaration

The file names its domain and its compositions:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/compositions-schema.yaml
domain: tickets

compositions:
  ticketSummary:
    resource: Ticket                   # the root resource, by its schema name
    fields: [id, name, status]         # optional; omit for every field
    links: true                        # optional; _links.self on the record
    include:                           # optional; related records
      comments:
        resource: Comment
        bind: ticketId                 # the field on a Comment holding its ticket's id
        filter: "item.visibility == 'public'"
        fields: [id, body, createdAt]
    endpoint:
      path: /tickets/{ticketId}/summary
      parentLink: true                 # optional; link to it from the ticket
```

Every composition has a `resource` and an `endpoint`. A resource is named by
the schema its endpoints return (`Comment`), not by its path.

### Joining records: `bind`

`bind` names the field on the included records that holds the parent's id,
such as `ticketId`. The parent is the record the include sits in: the root,
or, for an include nested inside another include, each record that include
finds. Each field takes its value from the parent's field of the same name,
when it has one; otherwise from the endpoint's path parameter of the same
name; otherwise the parent's id. A list of fields joins on several at once,
such as `[orderId, productId]`. A sectionView's sections and panel includes
have no parent record, so they take path parameters.

An include returns a list of the records it finds, or `[]` when there are
none. An include of a singleton resource, one per parent at a path with no id
of its own, returns that one record, or `null` when there isn't one;
`missing: empty` returns `{}` instead.

### Choosing fields: `fields`

`fields` lists the fields to return; leaving it out, or `['*']`, returns them
all. A dot path returns a nested field in its place (`customer.name`), and
`as` returns a field under another name (`ticketId as caseId`), so a
composition can give a client the names it expects. Validation checks each
field against the resource's schema.

### Choosing records: `filter`

A `filter` is a [CEL](https://cel.dev/) expression evaluated for each record
when the composition is read, with the record as `item`; only records it's
true for are returned. Reading a field the record doesn't have is an error,
and the record isn't returned; test for one with `has(item.field)`. A filter
always applies and can't be changed by the caller. It only limits what's
read, not what can be written.

The same resource can back several includes with different filters, such as
a ticket's `publicComments` and `internalNotes`, both from `Comment`.

On a sectionView's panel endpoints and its state lists, a caller narrows
what's returned with the same search, pagination and sort parameters as any
list endpoint, and on its index with the same search and pagination
parameters. A composition over one record has no list to narrow, so its
endpoint doesn't take them. See
[runtime filtering via standard search params](../decisions/resource-composition-0007-runtime-filtering-via-standard-search-params.md).
Which elements matter for a given use, as recorded in
[annotations](contract-metadata.md), is for the client to filter.

### Promoting fields: `flatten`

`flatten: true` drops an include's key and puts its fields directly on the
parent. For a collection, the first matching record is used, so validation
requires `bind` or `filter` beside it. Where a field's name is already on the
parent, the parent's own value stays. A flattened node has no key to put
links on, so validation refuses `flatten` and `links` together.

### Links

`links: true` on a node adds `_links.self` to each record, its URL at its own
endpoint, so a client knows where to write a change. Validation checks that
the resource has a GET by id for the link to point to. Links don't carry down to includes:
each node opts in.

`parentLink: true` on the `endpoint` is different: it adds
`_links.{compositionId}` to the root resource's own GET response, and to its
schema, so a client can find the composition from the record rather than
building its path:

```json
// GET /tickets/abc-123
{
  "id": "abc-123",
  "_links": { "ticketSummary": "/tickets/abc-123/summary" }
}
```

## sectionView

A `sectionView` is a set of named sections, each backed by its own resource,
with an index at the composition's endpoint and a panel endpoint for each
section, such as the details, comments and attachments of a ticket on a
review screen:

```yaml
compositions:
  ticketReview:
    compositeType: sectionView
    resource: Ticket
    endpoint:
      path: /tickets/{ticketId}/review
      parentLink: true
    state:
      schema:
        name: ReviewProgress
        type: object
        properties:
          status: { type: string, enum: [not_started, in_progress, complete], default: not_started }
    sections:
      comments:
        resource: Comment
        bind: ticketId
        index:
          fields: [id, body]
      attachments:
        resource: Attachment
        bind: ticketId
    panel:
      include:
        notes:
          resource: ReviewNote
          bind: ticketId
          filter: "item.section == section.name"
```

**Index** (`GET /tickets/{ticketId}/review`). The index is for moving
between sections, so each section is a link to its panel (`{ name, href }`)
by default. `index:` on a section adds its data: `index: { fields: [...] }`
those fields, `['*']` all of them, with an optional `filter`. The sections are
a list: `q` narrows them, such as to those whose state isn't complete, and
`limit` and `offset` page them, with `total`, `limit`, `offset` and `hasNext`
beside `sections`. The index doesn't take `sort`.

**Panel** (`GET /tickets/{ticketId}/review/{sectionName}`). Each section's
panel path is the endpoint's path followed by the section's key; it isn't
declared. A panel returns the section's records, with all fields unless the
section lists `fields`, plus everything in `panel.include`. In a filter,
`section.name` is the section being read. A section can declare `sortable`,
the fields its panel can be sorted by, as `x-sortable` does on a list
endpoint.

**Sections enum.** The build makes the section keys an enum named for the
composition, `TicketReviewSections`, so the list of sections is kept in one
place.

### Composition state

A `sectionView` can keep progress of its own, such as whether each section
has been reviewed, with `state:`. The framework creates, stores and serves
these records; no resource needs a field added for them.

`state:` declares the fields a client can write as JSON Schema, with a PascalCase
`name`, and the build generates the record's schemas and its GET, PUT and
PATCH endpoints. There's one record per section, or per item of a section
backed by a collection: a section's path lists its records, and an item's
path reads or writes one. A record is created by the first PUT or PATCH to
it; until then, reads return the schema's defaults. There's no POST or
DELETE, since the framework manages the records. `state:` goes on the
sectionView, for every section, or on one section. A
[state machine](behavioral-contract-dsl.md) can govern a state resource like
any other. The rules for naming and paths are in the
[composition pattern](../patterns/composition.md).

## editable

An `editable` composition is the records that change together, what
domain-driven design calls an aggregate, such as an order with its items and
payments. The client reads them as one document and changes any of them with
one JSON Patch ([RFC 6902](https://www.rfc-editor.org/rfc/rfc6902)):

```yaml
compositions:
  orderDetails:
    compositeType: editable
    resource: Order
    include:
      items:
        resource: OrderItem
        bind: orderId
      payments:
        resource: Payment
        bind: orderId
    endpoint:
      path: /orders/{orderId}/details
      parentLink: true
```

**Operations.** The build generates a GET and a PATCH at the endpoint
(`getOrderDetails`, `updateOrderDetails`). The PATCH takes
`application/json-patch+json` and requires an `Idempotency-Key`.

**Response.** The root record is under its resource name with a lowercase
first letter (`order`). Each collection include is an object keyed by record
id, so a patch path such as `/items/{itemId}/quantity` names the same record
however the list changes. A singleton include is one record or `null`.

```json
{
  "order": { "id": "abc-123", "status": "draft" },
  "items": { "i-1": { "id": "i-1", "orderId": "abc-123", "quantity": 2 } },
  "payments": {}
}
```

**What it leaves out.** Records come whole: there's no `fields`, `filter` or
`flatten`, and includes don't nest, because a patch has to see every record
and know whose field it names. There's no `sections`, `panel` or `state`.

**Applying a patch.** The server applies the patch to the document, works
out which records it adds, changes and removes, and makes each change through
that record's own operation (`createOrderItem`, `updatePayment`,
`deleteOrderItem`), as the caller, so each operation's permissions, guards,
`readOnly` fields and events apply. The patch is kept whole or not at all: if
any change is refused, nothing is saved and no events are sent.

A change can add a record under an id the client chooses, and another change
in the same patch can refer to it; removing a record deletes it through its
delete operation, along with records that refer to it where their
[x-relationship](../conventions/extensions.md#x-relationship) says to cascade,
and is otherwise refused.

**Errors.** They follow [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789),
and nothing is saved:

- `400`: the body isn't a JSON Patch.
- `403`: a change's own operation doesn't let the caller make it.
- `409`: the data changed since it was read: a `test` operation failed, or a
  record's state refuses its change.
- `415`: the body isn't `application/json-patch+json`.
- `422`: the patch can't be applied: a path names nothing in the document,
  or a change's own operation refuses it, such as one to a `readOnly` field.

**Detecting changes since a read.** Put a `test` operation before the
changes, with the value the client read. If the value is different now, the
patch is refused with `409` and nothing is saved, so the client can read the
document again rather than overwrite someone else's change:

```json
[
  { "op": "test", "path": "/items/i-1/quantity", "value": 2 },
  { "op": "replace", "path": "/items/i-1/quantity", "value": 3 }
]
```

## Overlay extensibility

A set changes a package's compositions with an
[overlay](../guides/overlay-guide.md) that names the domain with `x-domain`
([naming what an overlay changes](../guides/overlay-guide.md#naming-what-an-overlay-changes)),
using the same `overlay: 1.0.0` format and JSONPath targets as for OpenAPI
documents:

```yaml
overlay: 1.0.0
info:
  title: Add an escalation history composition
  version: 1.0.0
x-domain: tickets
actions:
  - target: $.compositions.escalationHistory
    description: Escalations of a ticket, newest first
    add:
      resource: Escalation
      bind: ticketId
      fields: [id, reason, escalatedAt]
      endpoint:
        path: /tickets/{ticketId}/escalation-history
```

Use `add:` for a new key: it creates the key only if it's absent, and stops
the build rather than overwriting. Use `update:` to merge into an existing
node, and `remove:` to drop one that doesn't apply. An `add:` value can be a
`$ref` to a file of its own, for a composition too large to write inline.

Common targets:

| What to add | Target path |
|---|---|
| A composition | `$.compositions.{name}` |
| A section in a sectionView | `$.compositions.{name}.sections.{sectionName}` |
| An include | `$.compositions.{name}.include.{key}` |
| An include in every panel | `$.compositions.{name}.panel.include.{key}` |

A section added by overlay appears in the index, gets its panel path, and is
added to the sections enum. See the
[Overlay Guide](../guides/overlay-guide.md#composition-overlays) for a full
example, and [Add a New Key](../guides/overlay-guide.md#add-a-new-key) for
`add:`.

## Contract artifacts

| Artifact | Location |
|---|---|
| A domain's compositions | `{domain}-compositions.yaml`, beside its OpenAPI document |
| The schema for composition files | [`base-contracts/schemas/compositions-schema.yaml`](../../base-contracts/schemas/compositions-schema.yaml) in blueprint-core |
| State machines for `state:` resources | the domain's `{domain}-state-machine.yaml` |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Declarative config over hand-authored endpoints](../decisions/resource-composition-0001-declarative-config-over-hand-authored-endpoints.md) | A generic runtime working from a declaration, GraphQL's model applied on the server, instead of endpoint code for each client |
| 2 | [Hypermedia links in composition responses](../decisions/resource-composition-0002-hypermedia-links-in-composition-responses.md) | Responses can link to each record's own endpoint, so clients know where to write; opt-in per node |
| 3 | [compositeType as a named discriminant](../decisions/resource-composition-0003-compositetype-as-a-named-discriminant.md) | A `compositeType` field chooses the behavior, rather than the declaration's shape implying it |
| 4 | [sectionView: navigation index with derived panels](../decisions/resource-composition-0004-sectionview-as-a-first-class-composite-type.md) | The index is links by default, with panel paths from section keys |
| 5 | [Composition-owned state](../decisions/resource-composition-0005-composition-owned-state.md) | Progress through a composition is declared in it, and its endpoints generated with the composition's |
| 6 | [Section keys as URL path segments](../decisions/resource-composition-0006-section-keys-as-url-path-segments.md) | Panel paths come from section keys; none declared per section |
| 7 | [Runtime filtering via standard search params](../decisions/resource-composition-0007-runtime-filtering-via-standard-search-params.md) | A sectionView's panel endpoints and state lists take the same search, pagination and sort parameters as other list endpoints, and its index the same search and pagination parameters |
| 8 | [parentLink for composition discovery](../decisions/resource-composition-0008-parentlink-for-composition-discovery.md) | A link on the root record, so clients follow links rather than building paths |
| 9 | [Static per-section panel paths](../decisions/resource-composition-0009-static-per-section-panel-paths.md) | Each section gets its own path, so each can have its own sort settings |
| 10 | [Compositions for other domains](../decisions/resource-composition-0010-compositions-for-other-domains.md) | The owning domain serves a composition another domain needs, named for what it holds; the reader maps it into its own model if its terms differ |

## References

- [Composition pattern](../patterns/composition.md)
- [Composition file schema](../../base-contracts/schemas/compositions-schema.yaml)
- [Build and Release](build-and-release.md)
- [Behavioral Contract DSL](behavioral-contract-dsl.md)
