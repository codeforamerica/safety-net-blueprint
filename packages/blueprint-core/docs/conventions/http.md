---
description: "Errors, idempotency, sorting, streaming, tracing and concurrent changes: the HTTP behavior every domain API shares."
---

# HTTP Conventions

These rules apply to every domain's API. For the endpoints each resource
has, see [REST Resource Patterns](resources.md); for how callers sign in, see
[Security](security.md).

## Errors

### Error body

Answer every error as Problem Details ([RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)),
`application/problem+json`, with the framework's shared `Error` body, in
`https://contracts.codeforamerica.org/core/components/responses.yaml#/Error`,
by referring to one of the shared responses (see
[Shared error responses](resources.md#shared-error-responses)):

```jsonc
{
  "type": "https://contracts.codeforamerica.org/core/problems/validation-error",  // the problem, by its URL
  "title": "Not valid",                  // the problem, in words, the same every time
  "status": 422,                          // the HTTP status
  "detail": "The request contains invalid data: priority must be one of: low, normal, high.",  // this time
  "code": "VALIDATION_ERROR",             // the code to check in your code
  "details": [{ "field": "priority", "message": "must be one of: low, normal, high" }]  // optional, one per problem
}
```

The codes are the platform's `problems` registry
(`platform-registry-problems.yaml`), each with its type, its title and what it
means, as RFC 9457's own registry of problem types lists them.
Add your own with a registry file of that domain and type, or change one with
an overlay:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/problems-schema.yaml
domain: platform
type: problems
entries:
  PAYMENT_DECLINED:                # the code, in capitals
    type: https://example.org/permits/problems/payment-declined   # required: a full URL, the same from every API
    title: Payment declined        # required: the same every time
    description: The card issuer declined the payment.
```

Write `type` as a full URL. RFC 9457 resolves a relative one against the
address that was called, so the same problem would get a different `type`
from each API. `extract(docs, 'registries')` reads the problems as it does any
registry.

### Status codes

Use each status for what it means here:

- `400`: the request can't be read: not JSON, a bad query parameter, or a
  required header missing.
- `401`: a token that fails its check, or no caller on a request about the
  caller themselves (a `me` path).
- `403`: the caller doesn't have a role an action requires.
- `404`: no such record, or no such parent.
- `409`: the record's state doesn't allow it: a state machine guard failed,
  the action isn't allowed from the record's state, the id or a unique key is
  taken, other records name it, or it's seeded from config.
- `422`: the body is JSON but breaks the schema, names a record that
  doesn't exist, or sets a `readOnly` field.
- `500`: an error in the server.

A client can retry a `409` after reading the record again; retrying a `4xx`
otherwise sends the same mistake.

### Codes the mock server sends

- `BAD_REQUEST` (400), `VALIDATION_ERROR` (422), `NOT_FOUND` (404),
  `CONFLICT` (409), `FORBIDDEN` (403), `UNAUTHORIZED` (401),
  `INTERNAL_ERROR` (500).
- `CONFIG_MANAGED` (409): see
  [Config-managed resources](resources.md#config-managed-resources).
- `IDEMPOTENCY_KEY_MISSING` (400) and `IDEMPOTENCY_KEY_REUSED` (422): see
  [Idempotency](#idempotency).
- `INVALID_SORT_FIELD` and `FIELD_NOT_SORTABLE` (400): see
  [Sorting](#sorting).
- `METHOD_NOT_ALLOWED` (405), `NOT_IMPLEMENTED` (501) for a call only an
  HTTP stub can answer, and `BAD_GATEWAY` (502) and `GATEWAY_TIMEOUT` (504)
  for a request [routed to a real service](../../../blueprint-mock-server/docs/mock-server.md#routing-to-a-real-service).
- `GONE` (410): the event stream was asked to resume after a
  `Last-Event-ID` the event log doesn't have.
- `UNSUPPORTED_MEDIA_TYPE` (415): an
  [editable composition](../patterns/composition.md#editable)'s `PATCH` not
  sent as `application/json-patch+json`.
- `SERVICE_UNAVAILABLE` (503): a write to a domain whose transaction stayed
  open too long, so the request wasn't made.

The mock server doesn't require a caller on create, read, update, delete or
list requests. An action needs one: with no `X-Caller-Id`, it answers `400`
`BAD_REQUEST`.

## Idempotency

An `Idempotency-Key` header lets a client retry a request that creates or
changes records without doing it twice. It follows the IETF HTTP API working
group's `Idempotency-Key` draft.

### Declaring it

An operation takes the header by listing the shared parameter:

```yaml
parameters:
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/IdempotencyKeyParam"
responses:
  '200':
    headers:
      Idempotent-Replayed:
        $ref: "https://contracts.codeforamerica.org/core/components/headers.yaml#/IdempotentReplayed"
  '422':
    $ref: "https://contracts.codeforamerica.org/core/components/responses.yaml#/IdempotencyKeyReused"
```

The parameter is required, so an operation that lists it requires a key.
List the `Idempotent-Replayed` header on its success responses. It applies
only to operations that declare it. The `PATCH` the build generates for an
[editable composition](../patterns/composition.md#editable) declares it;
declare it on any other create or action that a client may need to retry.
Requiring it of an operation that didn't before is a breaking change for its
clients.

The key is a string of 1 to 255 characters, unique to the request; a UUID is
recommended. It doesn't have to be a UUID, so a client can derive one from a
value it already has.

### What the server does

- No key, on an operation that requires one: `400`, `IDEMPOTENCY_KEY_MISSING`.
- A new key: the request is carried out. If it succeeds (`2xx`), its
  response is stored under the key. The response has
  `Idempotent-Replayed: false`.
- The same key with the same request (method, path and body): the stored
  response is sent again, with `Idempotent-Replayed: true`, and nothing is
  carried out.
- The same key with a different request: `422`, `IDEMPOTENCY_KEY_REUSED`.
- A request refused before it ran, such as one that failed validation, isn't
  stored, so the client can correct it and send it again with the same key.

The mock server keeps keys per caller, by the `X-Caller-Id` header, until
`POST /mock/reset`.

## Sorting

A list operation that allows `?sort=` declares the fields it may sort by in
[x-sortable](extensions.md#x-sortable), and lists the shared `SortParam`:

```yaml
get:
  operationId: listTickets
  parameters:
    - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/SortParam"
  x-sortable:
    fields: [createdAt, priority, name]
    default: "-createdAt"
```

Validation reports `x-sortable` without the parameter
(`sortable-param-required`), a field or tie-breaker the list's items don't
have (`sortable-field-unknown`, `sortable-tie-breaker-unknown`), a `default`
naming a field not in `fields`
(`sortable-default-not-in-fields`), and warns when a field looks sensitive
(`sortable-sensitive-field`) or when the parameter has no `x-sortable`
(`sort-without-x-sortable`).

### Syntax

List fields separated by commas, the first sorted first; prefix one with `-`
to sort it descending. Use dots for a nested field.

```text
sort=createdAt           # Oldest first
sort=-createdAt          # Newest first
sort=status,-priority    # By status, then highest priority first
sort=requester.name      # By a nested field
```

With no `sort`, the operation's `x-sortable.default` applies, if it has one.
A tie-breaker, `id` unless `tieBreaker` names another field, is added last,
so pages don't overlap; `tieBreaker: null` adds none. A record with no value in a sort field comes last
when sorting ascending and first when sorting descending.

### Field names

Every field name in `fields`, `default` and `tieBreaker` matches
`^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$`. Validation checks it,
and the mock server checks it again on every request. Sort field names end
up in queries that take no parameters, so an implementation checks each name
against this pattern and against `fields` before building a query.

### Errors

- `400 INVALID_SORT_FIELD`: the operation declares no sortable fields, or a
  name is malformed, repeated, or one too many (`maxFields`, 5 by default).
- `400 FIELD_NOT_SORTABLE`: the field isn't in `x-sortable.fields`.

## Streaming responses

A response that streams events uses `text/event-stream` (server-sent
events). Give it a schema that describes one event's data, usually a `$ref`
to it, not the stream as a whole: OpenAPI 3.1 tools read a stream's schema
that way, and a generated client checks every event against it. Never write
`type: string`: it tells a reader nothing, and a generated client refuses
every event. Validation reports it (`event-stream-message-schema`).

```yaml
responses:
  "200":
    content:
      text/event-stream:
        schema:
          $ref: "#/components/schemas/Event"
```

Say the rest in the operation's description: the `id` line, reconnecting
with `Last-Event-ID`, and what a server that can't stream answers.

## Tracing a request

Send a W3C Trace Context `traceparent` header to follow one request through
everything it causes. Every event a request causes carries its
`traceparent`; with none sent, the server starts a trace. See
[Traceparent](events.md#traceparent) in the event conventions.

## One change at a time

Changes to one record never overlap. On the server, actions and reactions
on a record take turns, each running to completion before the next starts,
and the next reads the record as the last one left it, checking its `from`
state and guards then.

## Changing an API

These changes keep existing clients working: adding an optional request
field, a response field, an endpoint, an optional query parameter, or an
enum value (clients ignore values they don't know).

These break them: removing or renaming a field, changing its type, removing
an enum value, changing a path, and making an optional field or parameter
required.

## Not built yet

- Version numbers in paths (`/v1/tickets`) and `Deprecation` and `Sunset`
  headers for an endpoint being removed.
- Batch operations: one request that creates, updates or deletes many records.
- Long-running operations: answering `202` with an operation to poll.
- ETags: `ETag` on reads, `If-Match` on writes refused with `412` when the
  record changed since it was read, and `If-None-Match` answered with `304`.
  The mock server passes these headers on when it
  [routes a request](../../../blueprint-mock-server/docs/mock-server.md#routing-to-a-real-service),
  but doesn't send or check them itself.
- An `X-Correlation-ID` header; use [`traceparent`](#tracing-a-request).
