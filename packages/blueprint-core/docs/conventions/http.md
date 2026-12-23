---
description: "Errors, versioning, idempotency, ETags, sorting and the other HTTP behavior every API shares."
---

# HTTP Conventions

## Error handling

### Response body

Standard error response body structure

#### Required fields

- `code`
  - `type`: string
  - `description`: Machine-readable error code (e.g., "VALIDATION_ERROR", "RESOURCE_NOT_FOUND")
- `message`
  - `type`: string
  - `description`: Human-readable error description

#### Optional fields

- `details`
  - `type`: array
  - `description`: Array of specific field-level errors
  - `items`:
    - `field`: Path to the field with error
    - `code`: Field-specific error code
    - `message`: Field-specific error message
- `retryable`
  - `type`: boolean
  - `description`: Whether the client should retry the request
- `retryAfter`
  - `type`: integer
  - `description`: Seconds to wait before retry (for rate limiting)

### Error codes

Error code taxonomy

#### Validation

- MISSING_REQUIRED_FIELD
- INVALID_FORMAT
- INVALID_VALUE
- VALUE_OUT_OF_RANGE
- FIELD_TOO_LONG

#### Business rules

- DUPLICATE_RESOURCE
- INVALID_STATE_TRANSITION
- PREREQUISITE_NOT_MET
- RESOURCE_LOCKED
- SLA_CONSTRAINT_VIOLATED

#### Authorization

- UNAUTHORIZED
- FORBIDDEN
- INSUFFICIENT_PERMISSIONS

#### System

- SERVICE_UNAVAILABLE
- UPSTREAM_TIMEOUT
- INTERNAL_ERROR

### HTTP status guidance

HTTP status code guidance

#### 400

- `description`: Malformed request (can't parse JSON, missing required query params)
- `retryable`: false

#### 401

- `description`: Authentication required or invalid credentials
- `retryable`: false

#### 403

- `description`: Authenticated but not authorized for this resource/action
- `retryable`: false

#### 404

- `description`: Resource not found
- `retryable`: false

#### 409

- `description`: Conflict (duplicate resource, concurrent modification)
- `retryable`: true
- `note`: Client should fetch current state and retry

#### 422

- `description`: Valid JSON but fails business validation
- `retryable`: false

#### 429

- `description`: Rate limited
- `retryable`: true
- `note`: Use retryAfter header

#### 500

- `description`: Unexpected server error
- `retryable`: true

#### 503

- `description`: Service temporarily unavailable
- `retryable`: true

## Versioning

> Status: Not yet implemented

- `strategy`: url-path
- `description`: Version in URL path (e.g., /v1/tasks, /v2/tasks)
- `current_version`: v1
- `supported_versions`:
  - v1

### Compatibility rules

#### Backward compatible

- Adding new optional request fields
- Adding new response fields
- Adding new endpoints
- Adding new enum values (clients must ignore unknown values)
- Adding new optional query parameters

#### Breaking changes

- Removing fields
- Changing field types
- Renaming fields
- Removing enum values
- Changing URL paths
- Making optional fields required

### Deprecation

- `notice_period_months`: 6

#### Headers

- `Deprecation`
  - `value`: `@<Unix timestamp>`
  - `description`: When the endpoint was or will be deprecated, as an RFC 9745 date (e.g. @1767225600)
- `Sunset`
  - `value`: `<HTTP date>`
  - `description`: When the endpoint will be removed, as an RFC 8594 HTTP date (e.g. Wed, 30 Jun 2027 00:00:00 GMT)
- `Link`
  - `value`: `<url>; rel="successor-version"`
  - `description`: Link to replacement endpoint/documentation

## Idempotency

> Status: Not yet implemented in mock server

RPC APIs: Required for all POST operations (actions may have side effects)

REST APIs: Required for POST (create) operations only

Ensures that retrying a request (due to network issues, timeouts, etc.)
does not cause duplicate side effects. Critical for RPC APIs.

### Applies to

Operations that declare the header, by listing the shared
IdempotencyKeyParam — today, adding an entry to a transcript. Whether every
create or action should require one is part of how contracts declare what a
caller must send; requiring it of an operation that did not before is a
breaking change for its clients.

### Mechanism

- `header_name`: Idempotency-Key
- `format`: A client-generated string, up to 255 characters, unique to the operation;
  a UUID is recommended. Not required to be a UUID, so a client can derive
  one from a value it already has, and someone trying the API can type
  `12345`.
- `declared_by`: The shared IdempotencyKeyParam in the base components. An operation lists
  it to require a key; the mock server honors the header only where an
  operation declares it.
- `required`: true for applicable operations
- `behavior`:
  1. Client generates unique key and includes in request header
  2. Server checks if key has been seen within retention window
  3. If seen: return stored response (do not re-execute)
  4. If new: execute operation, store response with key
- `retention_hours`: 24
- `note`: Keys are scoped per client/tenant

### Response headers

- `Idempotent-Replayed`
  - `values`:
    - "true"
    - "false"
  - `description`: Indicates whether this response is a replay of a previous request
  - `declared_by`: The shared IdempotentReplayed header in the base components
    (components/headers.yaml). An operation that lists
    IdempotencyKeyParam lists this header on its success responses, under
    the name Idempotent-Replayed.

### Error cases

| code | status | description |
| --- | --- | --- |
| `IDEMPOTENCY_KEY_REUSED` | 422 | Same key used with different request body |
| `IDEMPOTENCY_KEY_MISSING` | 400 | Required idempotency key not provided |

## Batch operations

> Status: Not yet implemented

REST APIs: Common for bulk CRUD (e.g., PATCH /tasks/batch)

RPC APIs: Rare; most RPC operations are single-action. If needed,
the process itself handles multiple items (e.g., bulk-reassign).

For operations that need to affect multiple resources in a single request.
Useful for bulk updates, imports, and administrative operations.
Primarily for REST APIs; RPC APIs typically handle batching internally.

- `endpoint_pattern`: `/{resources}/batch`
- `method`: POST

### Request body

#### Structure

- `operations`:
  - `type`: array
  - `max_items`: 100
  - `items`:
    - `action`:
      - `type`: string
      - `enum`:
        - create
        - update
        - delete
    - `id`:
      - `type`: string
      - `description`: Required for update/delete, omit for create
    - `data`:
      - `type`: object
      - `description`: Resource payload (for create/update)

### Response

#### Structure

- `total`: Total operations requested
- `succeeded`: Count of successful operations
- `failed`: Count of failed operations
- `results`:
  - `type`: array
  - `items`:
    - `index`: Position in request array
    - `action`: The action attempted
    - `status`: "succeeded" | "failed"
    - `id`: Resource ID (for successful creates)
    - `error`: Error details (for failures)

### Behavior

- `atomicity`: false
- `description`: Batch operations use partial success model - individual operations
  may succeed or fail independently. Client must check results array
  to determine outcome of each operation.
- `ordering`: Operations processed sequentially in array order
- `rate_limiting`: Batch counts as N requests toward rate limit

### Idempotency

Batch operations require idempotency key

- `scope`: Entire batch (not individual operations)

## Authentication

> Status: Not yet implemented

NOTE: States will use their own identity providers. This section defines the
interface contract, not the specific provider implementation.

## Streaming responses

A response that streams events uses text/event-stream (server-sent events).
Describe one message in its schema — the data of each event — not the
stream as a whole: OpenAPI 3.1 tools read a stream's schema that way, and
a generated client checks every event against it. OpenAPI 3.2 names this
itemSchema. Say the rest in the operation's description: the id line,
reconnecting with Last-Event-ID, and what a server that can't stream
answers.

### Rule

Give text/event-stream a schema that describes one event's data, usually
a $ref to it. Never `type: string`: it tells a reader nothing, and a
generated client refuses every event. validate reports it
(event-stream-message-schema).

### Example

```yaml
responses:
  "200":
    content:
      text/event-stream:
        schema:
          $ref: "#/components/schemas/Event"
```

## Correlation IDs

Unique identifier that follows a request through all services and logs.
Essential for distributed tracing and debugging.

### Header

- `name`: X-Correlation-ID
- `format`: UUID v4
- `behavior`:
  1. If client provides X-Correlation-ID, use it
  2. If not provided, generate a new UUID
  3. Include in all downstream service calls
  4. Include in all log entries
  5. Return in response header

### Response header

- `name`: X-Correlation-ID
- `description`: Echo back the correlation ID used for this request

### Logging integration

All log entries must include correlationId field

#### Example

```json
{
  "timestamp": "2024-01-15T10:30:00Z",
  "level": "info",
  "correlationId": "550e8400-e29b-41d4-a716-446655440000",
  "service": "task-api",
  "message": "Task created",
  "taskId": "abc-123"
}
```

### Propagation

Pass correlation ID to all downstream calls

#### Guidance

- Include X-Correlation-ID header in HTTP calls to other services
- Include in message queue message headers
- Include in async job metadata

## ETags

ETags and Optimistic Concurrency (RFC 9110, sections 8.8.3 and 13.1.1)

> Status: Not yet implemented — the mock server doesn't send ETags or check
> If-Match, and the framework contracts don't declare them.

### Rule

Give every resource that can change an ETag, and let a write name the
version it expects with If-Match. A write based on an outdated read is then
refused with 412, and doesn't overwrite a newer change.

### When to send If-Match

Send If-Match whenever a write is based on something read earlier: a
person saving a form they loaded, a state machine reaction that reads
records and then writes, a suggestion whose call was worked out from a
record. Use the ETag of the record that was read. A suggestion's call
carries it among its parameters, so accepting a suggestion made from an
outdated read fails instead of undoing a newer change.

### One change at a time

Changes to one record never overlap. Inside the server, actions and
reactions on a record take turns, each running to completion before the
next starts (state-machine-schema.yaml, actions). A write based on a read
the caller made earlier, such as a form a person loaded, sends If-Match,
and is refused with 412 if the record changed since.

### Response headers

#### ETag

- `description`: Send it on every read and write of a single resource; it identifies the version returned.
- `format`: Quoted string (e.g., "abc123" or W/"abc123" for weak)
- `generation`: Hash of resource content or version number

### Request headers

#### If-Match

- `description`: Accept it on every update, delete and action; apply the write only if it matches the current ETag.
- `behavior`:
  1. Client GETs resource, receives ETag
  2. Client PATCHes with If-Match: "etag-value"
  3. If ETag matches current: apply update, return new ETag
  4. If ETag doesn't match: return 412 Precondition Failed

#### If-None-Match

- `description`: Accept it on reads; return 304 when the client's copy is current.
- `behavior`:
  1. Client GETs resource, caches response with ETag
  2. Client GETs again with If-None-Match: "etag-value"
  3. If ETag matches: return 304 Not Modified (no body)
  4. If ETag differs: return 200 with new resource and ETag

### Error responses

#### 412

- `code`: PRECONDITION_FAILED
- `description`: If-Match ETag doesn't match current version
- `message`: Resource has been modified by another request
- `guidance`: Client should re-fetch and retry or notify user of conflict

#### 304

- `description`: Not Modified - resource unchanged since ETag
- `body`: Empty (client uses cached version)

### Implementation notes

- Keep ETags opaque to clients; don't expose version numbers directly.
- Use strong ETags for byte-for-byte comparison, weak ETags (W/"...") for semantic equivalence.
- Give a resource one ETag for the whole record, not one per field.

## Sorting

Standard query parameter for sorting list endpoint results. List
operations declare what's sortable via the `x-sortable` OpenAPI extension;
the mock server and any conforming adapter honor the resulting `?sort=`
query string with deterministic, paginatable ordering.

See `extensions.md` (x-sortable) for the full extension
reference and `components/parameters.yaml#SortParam` for the shared
parameter component that every sort-enabled list operation references.

### Parameter

- `component`: SortParam
- `name`: sort
- `location`: query
- `type`: string
- `description`: Comma-separated list of fields to sort by. Prefix with `-` for descending.
  First field is primary sort, subsequent fields are tie-breakers in
  declaration order. The configured per-endpoint tie-breaker is always
  appended for stable pagination.

### Syntax

- `ascending`: `fieldName`
- `descending`: `-fieldName`
- `multiple`: `field1,-field2,field3`
- `nested`: `name.lastName`

### Examples

```text
sort=createdAt           # Oldest first
sort=-createdAt          # Newest first
sort=status,-priority    # By status (asc), then priority (desc)
sort=-dueDate,createdAt  # By due date (desc), then created (asc)
sort=name.lastName       # Nested field via dot-notation
```

### Extension

Each list endpoint that allows ?sort= declares x-sortable and references
the SortParam component in its parameters. Its fields, and which fields
not to make sortable, are in extensions.md (x-sortable).

### Field name lexical rule

Every field name appearing in `fields`, `default`, or `tieBreaker` MUST
match the regular expression below. The pattern validator enforces this
at lint time; the runtime parser enforces it again as defense in depth.
This is a security boundary — field names are interpolated into ORDER BY
and json_extract path strings, which SQLite does not parameterize.

- `regex`: `^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`

### Null value ordering

Records with NULL in a sort field sort deterministically:

- ascending: NULL values appear last
- descending: NULL values appear first

This is implemented via COALESCE on the SQL side and documented here
so adapter implementations stay consistent across deployments.

### Error handling

#### Invalid field

- `status`: 400
- `code`: INVALID_SORT_FIELD
- `message`: "Unknown sort field: {field}"
- `when`: Client requested a sort field that does not exist on the resource
  schema, or the endpoint did not declare `x-sortable` at all.

#### Unsortable field

- `status`: 400
- `code`: FIELD_NOT_SORTABLE
- `message`: "Field '{field}' does not support sorting"
- `when`: Client requested a sort field that exists on the resource schema but
  is not in the endpoint's `x-sortable.fields` allowlist.

### Implementation notes

- Sort field names interpolate into raw SQL — adapters MUST validate against the lexical regex AND the allowlist before constructing any query
- The pattern doc recommends 3 or fewer sort fields; adapters MAY enforce stricter caps via `maxFields` and MUST apply an implicit ceiling when omitted
- Failed sort parses SHOULD log the offending field name at info level (not the raw query string, which may carry PII from other params) to support detection of probing

## Long running operations

> Status: Not yet implemented

Pattern for operations that take too long for a synchronous response.
Common in RPC APIs for complex business operations (e.g., batch
eligibility determination, bulk document processing).

### Threshold

Operations expected to take >30 seconds should be async

- `note`: Exact threshold depends on client requirements and infrastructure

### Pattern

- `name`: Polling with Operation Resource
- `flow`:
  1. Client POSTs to initiate operation
  2. Server returns 202 Accepted with operation ID and status URL
  3. Client polls status URL until complete
  4. When complete, status includes result or result URL

### Initiation

#### Request

- `method`: POST
- `path`: `/processes/{domain}/{resource}/{action}`
- `body`: Operation parameters
- `headers`:
  - `Idempotency-Key`: Required (operations are idempotent)

#### Response

- `status`: 202 Accepted
- `headers`:
  - `Location`: URL to poll for status
- `body`:
  - `operationId`: UUID
  - `status`: "pending" | "running"
  - `statusUrl`: `/operations/{operationId}`
  - `estimatedCompletionTime`: ISO 8601 datetime (optional)

### Status polling

#### Request

- `method`: GET
- `path`: `/operations/{operationId}`

#### Response pending

- `status`: 200
- `body`:
  - `operationId`: UUID
  - `status`: "pending" | "running"
  - `progress`: 0-100 (optional)
  - `message`: Human-readable status (optional)

#### Response completed

- `status`: 200
- `body`:
  - `operationId`: UUID
  - `status`: completed
  - `completedAt`: ISO 8601 datetime
  - `result`: Inline result (if small)
  - `resultUrl`: URL to fetch result (if large)

#### Response failed

- `status`: 200
- `body`:
  - `operationId`: UUID
  - `status`: failed
  - `error`:
    - `code`: Error code
    - `message`: Error description
  - `failedAt`: ISO 8601 datetime

### Cancellation

Allow clients to cancel long-running operations

#### Request

- `method`: DELETE
- `path`: `/operations/{operationId}`

#### Response

- `status`: 200 (cancelled) or 409 (cannot cancel - already complete)

### Polling guidance

- `initial_delay`: 1 second
- `max_delay`: 30 seconds
- `backoff`: Exponential with jitter
- `note`: Include Retry-After header in status responses

### Alternative patterns

#### Webhooks

- `description`: Server calls client webhook when complete
- `trade_off`: More complex but avoids polling overhead

#### Server sent events

- `description`: Client maintains connection for real-time updates
- `trade_off`: More complex, connection management issues

## Config-managed resources

Resources that exist in both a *-config.yaml file and as runtime API resources
(creatable via POST) carry a source field so consumers can distinguish system
entries from user-created ones without attempting a destructive operation first.
