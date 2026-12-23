---
description: "How to shape REST resources: list endpoints, search, CRUD operations and schemas."
---

# REST Resource Patterns

## Required info fields

### Fields

- `title`
  - `description`: Human-readable API name
  - `example`: `Applications API`
- `version`
  - `description`: API version (semver)
  - `example`: `1.0.0`
- `x-domain`
  - `description`: Business domain this API belongs to (see api_classification for values)
  - `required`: true
  - `example`: `intake`
- `x-status`
  - `description`: Lifecycle status; use alpha for new APIs (see api_classification for values)
  - `required`: true
  - `default`: alpha
  - `example`: `alpha`

### Note

The api:new generator scaffolds all required fields automatically.
Run npm run validate to catch missing fields.

## List endpoints

List Endpoint Pattern

### Required parameters

All REST list endpoints (GET /resources) must include these parameters

| name | ref | description |
| --- | --- | --- |
| `q` | `./components/common-parameters.yaml#/SearchQueryParam` | Search query using field:value syntax |
| `limit` | `./components/common-parameters.yaml#/LimitParam` | Maximum items to return (1-100, default 25) |
| `offset` | `./components/common-parameters.yaml#/OffsetParam` | Number of items to skip (default 0) |

### Response

Response schema must include these properties.
Pagination fields (total, limit, offset, hasNext) are defined in a shared
component and composed into each list schema via allOf:

```yaml
$ref: "./components/pagination.yaml#/Pagination"
```

States can swap the pagination strategy with a single overlay on Pagination.

#### Pagination component

`./components/pagination.yaml#/Pagination`

#### Required properties

| name | type | description |
| --- | --- | --- |
| `items` | array | Array of resources |
| `total` | integer | Total number of matching resources |
| `limit` | integer | Requested limit value |
| `offset` | integer | Requested offset value |

#### Recommended properties

| name | type | description |
| --- | --- | --- |
| `hasNext` | boolean | Whether more results exist beyond current page |

### Response schema suffix

Response schema naming: {Resource}List
Example: PersonList, ApplicationList

`List`

## Search syntax

Search Query Syntax

### Parameter name

`q`

### Description

Search query using field:value syntax. Multiple conditions separated by
spaces are ANDed together.

### Origin

Our own syntax, resembling GitHub's search and Elasticsearch's query
string without matching either. To support a standard filter syntax,
such as AIP-160 or OData $filter, add it as a search.style setting; don't
change q.

### Operators

| pattern | description | example |
| --- | --- | --- |
| `term` | Full-text match — any searchable text equals the term | `john` |
| `*term*` | Full-text contains | `*john*` |
| `term*` | Full-text starts with | `john*` |
| `*term` | Full-text ends with | `*son` |
| `field:value` | Exact match on field | `status:approved` |
| `field:*value*` | Field contains | `name:*john*` |
| `field:value*` | Field starts with | `name:john*` |
| `field:*value` | Field ends with | `email:*@example.com` |
| `field:"value"` | A value with spaces, in double or single quotes | `name:"john doe"` |
| `field:>value` | Greater than | `income:>1000` |
| `field:>=value` | Greater than or equal | `income:>=1000` |
| `field:<value` | Less than | `income:<5000` |
| `field:<=value` | Less than or equal | `income:<=5000` |
| `field:val1,val2` | Match any value (OR) | `status:approved,pending` |
| `-field:value` | Exclude/negate | `-status:denied` |
| `field:*` | Field exists (not null) | `email:*` |
| `-field:*` | Field does not exist (null or absent) | `-deletedAt:*` |
| `field.nested:value` | Nested field using dot notation | `address.state:CA` |

### Case

An exact match on a field (field:value) compares case as written. Every
other text match ignores case: full-text terms, and contains, starts with
and ends with on a field.

### Lists

A condition on a list matches when any item matches. That holds for a
list of values (programs:snap) and for a list of objects anywhere along
a dotted path (members.firstName:Jo, any member named Jo).

Each condition is checked on its own. members.firstName:Jo
members.age:>60 matches when some member is named Jo and some member,
not necessarily the same one, is over 60. q has no way to require the
same item.

This matches GitHub (label:bug), Elasticsearch and KQL, and AIP-160's
has operator (:).

## CRUD operations

CRUD Operations

RPC / State Transition Endpoints

Generated from state machine triggers. Each trigger becomes a POST endpoint
on the item path: POST /{resources}/{resourceId}/{trigger}

### Create

CREATE - POST /resources

- `method`: POST
- `path_pattern`: `/{resources}`
- `success_response`:
  - `code`: 201
  - `description`: Resource created successfully
  - `headers`:
    - `Location`
      - `description`: URL of the newly created resource
      - `format`: uri
  - `body`: Created resource object
- `error_responses`:
  - 400
  - 409
  - 422
  - 500
- `request_body`:
  - `required`: true
  - `schema_suffix`: Create
  - `description`: Payload to create a new {resource}
- `chosen_id`:

  Reference NewId (the framework's defs/operations.yaml) from every Create schema,
  so a caller may choose the new record's id. Without one the server sets
  it; answer 409 when another record has it. A Create schema that closes
  its fields uses unevaluatedProperties: false, which counts the
  referenced id; additionalProperties: false would refuse it.

### Read

READ (single) - GET /resources/{id}

- `method`: GET
- `path_pattern`: `/{resources}/{resourceId}`
- `success_response`:
  - `code`: 200
  - `description`: Resource retrieved successfully
  - `body`: Resource object
- `error_responses`:
  - 404
  - 500

### List

READ (list) - GET /resources

- `method`: GET
- `path_pattern`: `/{resources}`
- `success_response`:
  - `code`: 200
  - `description`: Paginated list of resources
  - `body`: List response with items array
- `error_responses`:
  - 400
  - 500
- `parameters`: See list_endpoints section

### Update

UPDATE - PATCH /resources/{id}

- `method`: PATCH
- `path_pattern`: `/{resources}/{resourceId}`
- `success_response`:
  - `code`: 200
  - `description`: Resource updated successfully
  - `body`: Updated resource object
- `error_responses`:
  - 400
  - 404
  - 422
  - 500
- `request_body`:
  - `required`: true
  - `schema_suffix`: Update
  - `description`: Partial update payload for {resource}

### Delete

DELETE - DELETE /resources/{id}

- `method`: DELETE
- `path_pattern`: `/{resources}/{resourceId}`
- `success_response`:
  - `code`: 204
  - `description`: Resource deleted successfully
  - `body`: null
- `error_responses`:
  - 404
  - 500

## Sub resource paths

Shared Components

### Collection

Collection sub-resource

Follows the same conventions as top-level CRUD endpoints. Collection path
supports GET (list) and POST (create). Item path supports GET, PATCH, and
DELETE. This mirrors how GitHub (POST /repos/{owner}/{repo}/issues,
PATCH /repos/{owner}/{repo}/issues/{number}) and Google Calendar
(POST /calendars/{id}/events, DELETE /calendars/{id}/events/{eventId})
handle nested resources.

Whether a parallel top-level collection exists depends on the resource.
Some child resources are only accessible via the nested path; others also
have a top-level collection for cross-parent queries.

#### Collection path

- `pattern`: `/{resources}/{resourceId}/{subResources}`
- `methods`:
  - `GET`:
    - `description`:

      Scoped list of child resources belonging to the parent. Identical
      response shape and query parameters as a top-level list endpoint:
      items, total, limit, offset, hasNext; supports q / limit / offset.

    - `success_response`:
      - `code`: 200
      - `body`: Standard list response (items, total, limit, offset, hasNext)
    - `error_responses`:
      - 400
      - 500
  - `POST`:
    - `description`:

      Create a child resource scoped to the parent. The parent ID in the
      URL replaces the need to include it in the request body. Returns 201
      with a Location header pointing to the new child item path.

      The request schema describes only what the client sends. The
      parent ids come from the path: the body is validated as sent, and
      every path param is added to the stored record afterwards, so
      nested routes (e.g.
      /applications/{applicationId}/members/{memberId}/incomes) carry
      both the parent and grandparent FK. A request schema may be closed
      (additionalProperties: false) and need not declare the path params.

    - `success_response`:
      - `code`: 201
      - `headers`:
        - `Location`
          - `description`: URL of the newly created child resource
    - `error_responses`:
      - 400
      - 422
      - 500

#### Item path

- `pattern`: `/{resources}/{resourceId}/{subResources}/{subResourceId}`
- `methods`:
  - `GET`:
    - `description`: Get a specific child resource by ID.
    - `success_response`:
      - `code`: 200
      - `body`: Child resource object
    - `error_responses`:
      - 404
      - 500
  - `PATCH`:
    - `description`: Partial update of a specific child resource. All fields optional.
    - `success_response`:
      - `code`: 200
      - `body`: Updated child resource object
    - `error_responses`:
      - 400
      - 404
      - 422
      - 500
  - `DELETE`:
    - `description`: Delete a specific child resource.
    - `success_response`:
      - `code`: 204
    - `error_responses`:
      - 404
      - 500

#### Examples

```text
GET    /applications/{applicationId}/documents
POST   /applications/{applicationId}/documents
GET    /applications/{applicationId}/documents/{documentId}
PATCH  /applications/{applicationId}/documents/{documentId}
DELETE /applications/{applicationId}/documents/{documentId}
GET    /tasks/{taskId}/comments
```

### Singleton

Singleton sub-resource: exactly one child per parent

Example:

```text
GET   /applications/{applicationId}/interview
PATCH /applications/{applicationId}/interview
```

Exactly one child resource per parent. The parent ID fully identifies the
child — no {subResourceId} in the path. Use when a regulatory or domain
obligation produces exactly one record per parent (e.g., one Interview per
application per certification period).

#### Path pattern

`/{resources}/{resourceId}/{subResource}`

#### Methods

- GET
- PATCH

#### Description

Returns or updates the single child resource associated with the parent.
No {subResourceId} in the path — the parent ID is the full key.
GET returns the resource object directly (not wrapped in items[]).
PATCH follows the standard partial-update pattern (all fields optional,
returns updated resource).

#### Success responses

- `get`:
  - `code`: 200
  - `body`: Resource object (not wrapped in items[])
- `patch`:
  - `code`: 200
  - `body`: Updated resource object

#### Error responses

- `404`: Child not yet created for this parent

#### Notes

- Segment is singular — signals a one-to-one relationship.
- No POST — singletons are system-created (e.g., by the rules engine),
  not caller-created.
- No DELETE — the singleton exists for the lifetime of the parent.
- The child is also accessible at its own item endpoint
  (GET /{subResources}/{subResourceId}) via its id field.

#### Examples

```text
GET   /applications/{applicationId}/interview
PATCH /applications/{applicationId}/interview
```

### Editable composition

Editable composition: related records changed together

Example:

```text
GET   /applications/{applicationId}/details
PATCH /applications/{applicationId}/details
```

#### Rule

When a client changes several related records at once — a new member
and their income, or an assistant's proposed changes previewed on a
copy — declare a composition with compositeType: editable rather than
asking the client to make one call per record. It's a wrapper over the
records' own operations: it adds one document to read and patch, all or
nothing across the changes, and the order that lets one change name a
record another creates. The build generates its
GET and its PATCH (update{Name}); don't write them by hand.

#### Shape

The root record sits under its resource name with a lowercase first
letter (application). Each include sits beside it, keyed by record id,
or, for a singleton, as one record or null. Records come whole, and
includes don't nest: bind each to the root, and let records refer to
each other by id, as they're stored.

#### Patch

The PATCH takes a JSON Patch (RFC 6902) as application/json-patch+json
and requires an Idempotency-Key. It applies all or nothing: each change
goes through its record's own operation, as the caller, so permissions,
guards and events apply as they would to that call. To add a record, add
it under an id the caller chooses (/members/{newId}); another change in
the same patch may name that id. Use a test operation before a change
that depends on a value the client read.

#### Refused

A change the record's own operation would refuse, such as one to a
field marked readOnly, or to the field binding a record to the root, is
refused with 422, and nothing is saved. The composition adds no rules
of its own: what a client may change in a record through it is what it
may change through that record's operations.

#### Examples

```text
GET   /applications/{applicationId}/details
PATCH /applications/{applicationId}/details
```

### Tagging

OpenAPI tags for sub-resources

Each sub-resource gets its own tag, separate from the parent resource tag.
This keeps the API reference nav readable and groups operations by the
resource type they act on.

Example:

```text
/applications/{id}/members → tag: Household Members   (not Applications)
/determinations/{id}/decisions → tag: Decisions       (not Determinations)
```

#### Rule

Sub-resource operations use a tag distinct from the parent resource tag.

#### Rationale

Grouping sub-resource operations under the parent tag buries them — readers
scanning the nav cannot tell at a glance that a nested resource exists.
A dedicated tag gives the sub-resource a visible entry in the nav.

#### Format

Title-cased plural noun matching the sub-resource concept.

Server-initialized collections

Some sub-resource collections are pre-populated by the server rather than
created by the caller. Callers read the list and update entries by id via
PATCH /{resources}/{resourceId}/{subResources}/{subResourceId}.

Prefer this over upsert endpoints (PATCH-by-composite-key). Upsert conflates
create and update, requires the caller to know the composite key, and makes
it impossible to distinguish "entry does not exist" from "entry exists with
these values." Only use an upsert endpoint if there is a documented reason
why server initialization is not feasible.

Examples:

- ReviewProgressEntry — initialized per section when a task is claimed
- Interview — singleton, system-created on application submission

## Shared components

Events Endpoint Pattern

Every domain API that emits domain events must expose a GET /events endpoint.
This provides a queryable event log for REST polling consumers and serves as
the on-ramp to pub/sub — the same event types and payloads are delivered via
broker subscription in a pub/sub implementation.

Events are returned as CloudEvents 1.0 envelopes (see schemas/events-schema.yaml).
Query parameters use CloudEvents attribute names for consistency with the
event payload itself.

### Error responses

Error responses - use $ref to these

| code | ref | description |
| --- | --- | --- |
| `400` | `./components/common-responses.yaml#/BadRequest` | Invalid request parameters or body |
| `404` | `./components/common-responses.yaml#/NotFound` | Resource not found |
| `422` | `./components/common-responses.yaml#/UnprocessableEntity` | Request body failed validation |
| `500` | `./components/common-responses.yaml#/InternalError` | Unexpected server error |

### Parameters

Query parameters - use $ref to these

| name | ref |
| --- | --- |
| `search` | `./components/common-parameters.yaml#/SearchQueryParam` |
| `limit` | `./components/common-parameters.yaml#/LimitParam` |
| `offset` | `./components/common-parameters.yaml#/OffsetParam` |

### Reusable schemas

Reusable schemas - import and reference as needed

- `./components/common.yaml#/Address`
  - `description`: Physical mailing address
  - `fields`: addressLine1, addressLine2, city, state, zip, county
- `./components/common.yaml#/Name`
  - `description`: Person's name
  - `fields`: firstName, middleInitial, middleName, lastName, maidenName
- `./components/common.yaml#/PhoneNumber`
  - `description`: Phone number with regex validation
  - `pattern`: `^\+?[0-9 .\-()]{7,20}$`
- `./components/common.yaml#/Email`
  - `description`: Email address
  - `format`: email
  - `maxLength`: 320

## Schema patterns

Schema Patterns

### Resource base fields

Every resource should have these standard fields

- `id`
  - `type`: string
  - `format`: uuid
  - `readOnly`: true
  - `description`: Unique identifier (server-generated)
- `createdAt`
  - `type`: string
  - `format`: date-time
  - `readOnly`: true
  - `description`: Timestamp when resource was created
- `updatedAt`
  - `type`: string
  - `format`: date-time
  - `readOnly`: true
  - `description`: Timestamp when resource was last updated

### Common fields

Common field patterns

#### Date of birth

Dates

- `type`: string
- `format`: date
- `example`: `1990-05-15`

#### Social security number

SSN (optional, sensitive)

- `type`: string
- `pattern`: `^\d{3}-\d{2}-\d{4}$`
- `example`: `123-45-6789`

#### Monetary amount

Money/currency

- `type`: number
- `minimum`: 0
- `description`: Amount in dollars
- `example`: `1500.00`

#### Status pattern

Status enums

- `type`: string
- `enum`: Define allowed values
- `description`: Current status of the resource

#### Enum extensibility

Enum extensibility via overlay

- `principle`:

  Use enum for domain values in the base blueprint. States that need additional
  values extend the enum via overlay — that is what the overlay process is for.
  Do NOT default to open string "for extensibility"; that sacrifices validation
  and contract clarity unnecessarily.

- `applies_to`:

  Status fields, disposition fields, type classifiers (taskType, serviceType,
  failureReason, callMode), event data payload fields, request body fields.

- `example`:

  ```yaml
  # Base blueprint defines known values as enum:
  disposition:
    type: string
    enum: [approved, denied, referred]
    description: |
      Outcome of the intake review. States add values via overlay
      (e.g., pending_appeal, referred_to_snap_only).
  ```

### Schema variants

Schema variants for CRUD

#### Base

- `description`: Full resource schema with all fields including server-managed readOnly fields
- `suffix`: `""`

#### Writable

- `description`:

  Intermediate base schema containing only client-writable fields (no readOnly fields,
  no server-managed fields like id, createdAt, updatedAt). Create and Update schemas
  extend this base. Use this pattern whenever any writable field needs a different
  sub-schema on write vs read (e.g., SlaInfoCreate vs SlaInfo). Always extract this
  base even when there is no immediate substitution need — it prevents the allOf
  contradiction bug and keeps Create/Update schemas consistent.

- `suffix`: Writable
- `composition`:
  - `base`: extends ResourceWritable via allOf
  - `full_resource`: allOf [ResourceWritable, server-managed fields]
  - `create`: allOf [ResourceWritable, required fields, write-only overrides]
  - `update`: allOf [ResourceWritable, minProperties: 1]
- `example`:

  ```yaml
  TaskWritable:        # client-writable fields only
    type: object
    properties:
      name: ...
      status: ...
      slaInfo:
        items: $ref SlaInfoCreate   # write schema here

  Task:                # full read schema
    allOf:
      - $ref: TaskWritable
      - type: object
        properties:
          id: { readOnly: true }
          slaInfo:
            items: $ref SlaInfo    # read schema overrides write schema
          createdAt: { readOnly: true }
          updatedAt: { readOnly: true }

  TaskCreate:
    allOf:
      - $ref: TaskWritable
      - type: object
        required: [name, status]

  TaskUpdate:
    allOf:
      - $ref: TaskWritable
      - type: object
        minProperties: 1
  ```

#### Create

- `description`: Schema for POST requests (extends ResourceWritable, declares required fields)
- `suffix`: Create

#### Update

- `description`: Schema for PATCH requests (extends ResourceWritable, all fields optional)
- `suffix`: Update

#### List

- `description`: Response schema for GET collection endpoints
- `suffix`: List

### Closing composed schemas

Closing schemas that use allOf composition

#### Description

Use unevaluatedProperties: false (not additionalProperties: false) to close
schemas that compose properties via allOf, oneOf, or anyOf.

additionalProperties: false only considers properties declared directly on
the schema object — it cannot see properties inherited through $ref or
composition keywords, so it rejects them as "additional." This breaks the
Writable composition pattern: a Task schema that composes TaskWritable via
allOf would reject every writable field if additionalProperties: false were
set on the Task schema.

unevaluatedProperties: false (JSON Schema 2019-09+) considers a property
"evaluated" if it was declared in any allOf/oneOf/anyOf branch, making it
the correct choice for composed schemas.

#### Rule

- Use unevaluatedProperties: false on the base resource schema ({Resource}).
- Use additionalProperties: false only on schemas that declare all properties
  directly (no allOf/oneOf/anyOf composition), such as {Resource}List.
- Never use additionalProperties: false on a schema that composes via allOf.

#### Example

```yaml
TaskWritable:           # no closing keyword — it is a base to be composed
  type: object
  properties:
    name: ...

Task:                   # unevaluatedProperties: false — correct for allOf
  unevaluatedProperties: false
  allOf:
    - $ref: TaskWritable
    - type: object
      properties:
        id: ...

TaskList:               # additionalProperties: false — correct, no composition
  type: object
  additionalProperties: false
  properties:
    items: ...
```

### Sub resource schema properties

Compositional sub-resources as parent schema properties

#### Description

When a resource has a compositional sub-resource — one that is part of the
parent's primary representation rather than an independently-lifecycled
entity — the parent schema should declare the sub-resource collection as a
typed property.

This mirrors how major APIs model nested data: Stripe's PaymentIntent embeds
charges[] because charges are part of what a payment intent is; Kubernetes
Pod embeds containers[] because containers are definitionally part of a pod's
spec. Neither embeds independent entities: Stripe Customer does not embed
invoices[], GitHub Repository does not embed issues[].

The distinction:

- Compositional: the child exists as part of the parent's data model.
  The child has no meaningful existence independent of the parent.
  Examples: ApplicationMember, HouseholdExpense, IncomeEntry
- Associative/independent: the child is a separate resource that happens
  to reference the parent via FK. The child can be queried, filtered, and
  managed without loading the parent.
  Examples: Document, Note, AuditLogEntry, Task

#### Rule

Compositional sub-resources: declare as a typed property on the parent
schema. The property type is array with items $ref to the child schema.

Associative sub-resources: use FK-only. The child carries {parentId};
the parent schema has no property for the child collection.

#### Tooling note

A typed property on the parent is required for spec-relative path navigation.
application.members[].dateOfBirth is only a valid spec-relative path if
Application declares members as a typed array property. FK-only relationships
have no spec-relative path traversing from parent to child — annotate the
child schema directly (e.g., applicationMember.dateOfBirth).

#### Example

```yaml
# Compositional — Application declares members as a typed property
ApplicationWritable:
  type: object
  properties:
    members:
      type: array
      items:
        $ref: "#/components/schemas/ApplicationMember"

# Associative — Document carries applicationId; Application has no documents property
Document:
  properties:
    applicationId:
      type: string
      format: uuid
      x-relationship:
        resource: Application
```

### Immutable type pattern

Immutable type fields in categorized resources

#### Description

When a resource uses a type field as its categorical identity (e.g. income type,
asset type, expense type), type is immutable after creation. Clients that need to
change the type must delete and recreate the record.

This applies to both plain categorical resources (Deduction, Expense, AssetDisposal)
and discriminated union resources (Income, Asset, Job, HealthPlan) where type drives
oneOf variant selection.

#### Rationale

Type fields determine which fields are valid (especially for discriminated unions),
how eligibility rules apply, and how the record is categorized in program calculations.
Allowing type mutation creates ambiguity about which variant-specific fields are valid
and risks silent miscategorization in eligibility outcomes.

#### Rule

Do NOT include type in the base schema required list. Instead:

- Plain categorical schemas (Deduction, Expense, AssetDisposal): add type to required
  in the Create schema (allOf second member), not the base schema.
- Discriminated union schemas (Income, Asset, Job, HealthPlan): type is already enforced
  by the oneOf/discriminator at the root — no change needed to Create schemas.
- Update schemas for discriminated unions must $ref the base sub-schema
  (e.g. IncomeBase, AssetBase) NOT the discriminated root, so the oneOf does not
  require type in PATCH bodies.

#### Examples

- `plain_categorical`:

  ```yaml
  # Base schema — type not in required
  Deduction:
    required: [amount]
    properties:
      type: { $ref: DeductionType }
      amount: { type: number }

  # Create schema — type required here
  DeductionCreate:
    allOf:
      - $ref: Deduction
      - required: [type, memberId]

  # Update schema — type not required (inherits from base)
  DeductionUpdate:
    allOf:
      - $ref: Deduction
      - minProperties: 1
  ```

- `discriminated_union`:

  ```yaml
  # Update schema references base sub-schema, not the discriminated root
  IncomeUpdate:
    allOf:
      - $ref: income.yaml#/$defs/IncomeBase   # NOT income.yaml (root oneOf)
      - minProperties: 1
  ```

### Foreign keys

Foreign key references to other schemas

#### Description

Foreign key references use the naming convention {entityName}Id with format: uuid
and MUST declare an x-relationship annotation identifying the related resource.
This enables relationship resolution, seed data generation, and design reference tooling.

#### Naming convention

- `pattern`: `{SchemaName}Id`
- `format`: uuid
- `example`: `personId references Person, householdId references Household`

#### Required annotation

- `extension`: x-relationship
- `required_fields`:
  - resource
- `description`:

  Every FK field must declare which resource it references. When it
  references a resource in another domain, add domain: with that domain.
  Set the default style for every reference with relationships.style in
  the set's blueprint.yaml (packages/blueprint-core/docs/guides/contract-sets.md#settings); set a
  per-field style by overlay or in the contract.
  Use resource: External for fields that identify records in systems outside
  the blueprint (e.g., vendor case IDs). The seed generator skips External fields.
  Use resource: Polymorphic for an id whose resource is given by a type field
  beside it (e.g., subjectId with subjectType). Name the type field with
  discriminator.propertyName, and make it an enum. Each enum value names a
  resource in the reference's own domain by its name in snake_case
  (application_member → ApplicationMember); for any other value, add a
  discriminator.mapping entry: { resource, domain } (leave domain out for
  the reference's own domain), or External for something outside the
  contracts. A polymorphic reference is checked on write and reached by
  onDelete like any other FK. See extensions.md
  (x-relationship) for detail.

#### Examples

```yaml
- field: personId
  type: string
  format: uuid
  description: Reference to the Person record
  x-relationship:
    resource: Person
- field: applicationId
  type: string
  format: uuid
  description: Reference to the Application record
  x-relationship:
    resource: Application
- field: externalVendorId
  type: string
  format: uuid
  description: References a record in the state's vendor case management system
  x-relationship:
    resource: External
- field: applicationId
  type: string
  format: uuid
  description: Reference to another domain's Application record
  x-relationship:
    resource: Application
    domain: intake
- field: subjectId
  type: string
  format: uuid
  description: Polymorphic reference — target type determined by subjectType
  x-relationship:
    resource: Polymorphic
    discriminator:
      propertyName: subjectType
      mapping:
        member: { resource: ApplicationMember }
        case: { resource: Case, domain: case-management }
        vendor_record: External
```

#### Validation

- `error`: FK field missing x-relationship annotation
  - `condition`: field ends in 'Id', has format uuid, and lacks x-relationship
- Tooling detects FK fields when field ends in 'Id' and has format: uuid
- The schema name is derived by removing 'Id' suffix and capitalizing
- Works for both top-level properties and nested array items
- resource: External is a reserved value — seed generator skips these fields
- resource: Polymorphic is a reserved value — validation fails when discriminator.propertyName names no field beside it, the type field isn't an enum, or an enum value names no resource
- `warning`: FK names a resource not defined in its own domain and declares no domain

### Enums over open strings

#### Description

Use enum for domain values with a known baseline set
(e.g. disposition: approved | denied | referred). Do NOT default to an
open string "for extensibility" — states that need additional values
extend the enum by overlay, which is exactly what the overlay process
is for. Applies to event data payloads, request bodies, and responses.

#### Examples

```text
[taskType, disposition, serviceType, failureReason, callMode]
```

### Null and absent

#### Description

Treat null and absent as different values. A property typed `string`
can't hold null; only `type: [string, "null"]` can. Sending null where
the schema doesn't accept it makes the body invalid, and breaks
generated clients (a Zod `.optional()` rejects null; only `.nullable()`
accepts it).

- Leave out a property that has no value. Never fill one in as null.
- Send null only where the property's schema accepts null.
- On create, default a property that is required and accepts null to
  null, and a required array to []; leave out an optional property
  nobody gave.

#### Value expressions

Wherever a value expression fills something in — a call's request body,
by method and path or by operationId; an emit's data; an action's
response.payload; a set:; a ruleset's inputs; a procedure's with: —
apply the same rule:

- An expression that finds nothing leaves its property out. A set: sets
  nothing.
- An expression that finds null, or a literal null, is sent, unless the
  schema the value goes into doesn't accept null there; then the
  property is left out. That schema is the operation's request schema,
  the event's data schema, the action's response.schema, or the field
  on the machine's resource. Where none is declared, null is sent.
- A PATCH therefore leaves a property it leaves out as it was. To clear
  one, write a literal null where the property accepts it.
- A required property left out fails the schema, which names it.

#### Exceptions

Apply the rule only where a value is filled in. Don't apply it where one
is looked up — a where: in a context binding or forEach, a guard's field
or value: leaving a condition out of a where: would match every record.
What a missing value means in a lookup isn't settled yet, and differs by
where it comes from: in a binding, a missing $object field finds no
record while a missing $this or $alias field matches null; in forEach,
a missing $request field skips the loop while any other matches null.
Data a client wrote — a composition's patch, a stored call such as a
suggestion's — is sent as written.

#### Why

Decided for records the mock creates (July 2026), after null-filling
optional fields gave invalid responses; extended to value expressions
(November 2026) when an action's response came back with nulls its
schema refused.

#### Prior art

- Zalando RESTful API Guidelines, which treat null and absent alike only for a property that is both optional and nullable
- Stripe, which sends null for unset properties and marks each one nullable in its spec

## Config managed resources

Config-managed resources

### Description

Some collections contain both "system" resources (defined in a *-config.yaml
deployment artifact, present in every deployment) and "user" resources (created
at runtime via the API). The source field signals which is which, enabling
frontends to disable destructive actions for system resources upfront rather
than discovering the constraint via a 409.

### Industry context

This pattern is consistent with how major platforms handle system vs. user resources:

- ServiceNow: sys_scope distinguishes system (global) from user/app-scoped records
- Salesforce: Type or source enum fields on Queue and other admin objects
- IBM Cúram: systemFlag boolean on reference data tables
- JSM: permission-based only (no field; 403/405 is the signal — less consumer-friendly)

### Catalog

#### Description

Every key of a config file other than the envelope ($schema, domain,
capability) is a catalog, and declares the resource its entries are. The
resource is found by name among the OpenAPI documents of the config's
domain, never by the catalog's key or a collection name. A key in any
other shape is a validation error (not-a-catalog), and so is a resource
no API of the domain serves (unknown-config-resource).

#### Example

```yaml
queues:
  resource: Queue
  entries:
    - id: ae5ed10f-657d-55f3-b53c-b381ec583a1e
      name: snap-intake
```

### Source field

#### Description

Required on every resource a catalog seeds; validation fails when it is
missing (config-resource-without-source). Declared once, as the shared
ConfigSource enum, and referenced from each resource.

#### Reference

`https://contracts.codeforamerica.org/core/defs/enums.yaml#/$defs/ConfigSource`

#### Values

- `system`: Seeded from *-config.yaml. Can be changed through the API where the API allows it; cannot be deleted (409).
- `user`: Created through the API; deletable where the API allows it.

#### Placement

top-level resource schema property, alongside id/createdAt/updatedAt

#### Example

```yaml
Queue:
  type: object
  required: [id, name, source, createdAt, updatedAt]
  properties:
    source:
      $ref: "https://contracts.codeforamerica.org/core/defs/enums.yaml#/$defs/ConfigSource"
```

### Deploying

#### Rule

A deploy seeds only the entries not already there. It never overwrites or removes a record.

#### Rationale

A record seeded from config can be changed through the API, and that
change, with its update event, has to mean what it says. If a deploy
reset seeded records to the file, an edit would silently vanish at the
next deploy, while the event history still showed it.

#### Consequence

After the first deploy, the file is only where an entry starts. Changing a
seeded entry in the file afterwards has no effect on a running system;
change it through the API, or as a data migration.

### Mock server behavior

#### Config seeding

Config entries are inserted with source set to "system", into the collection
of the resource the catalog names, unless a record with the id is already there.

#### Runtime create

POST handler sets source to "user" for collections a catalog seeds.

#### Delete guard

DELETE returns 409 CONFIG_MANAGED for any resource with a config-managed ID.

#### Reset

POST /mock/reset starts the demo over: it empties the store and seeds the
catalogs again, discarding changes made through the API. That is reset
behavior, not deploy behavior.

File Structure

Name and place contract files as packages/blueprint-core/docs/conventions/contract-files.md says.

API Classification

Extensions for organizing and identifying APIs without folder restructuring.
These extensions enable filtering, documentation generation, and tooling
without requiring physical file reorganization.

Note: x-actors still applies but belongs to contract
artifacts (state machine YAML), not a separate API metadata layer. See
packages/blueprint-core/docs/concepts/contract-driven-architecture.md.
