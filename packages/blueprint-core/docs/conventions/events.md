---
description: "How domain events are named and shaped, and the event log that holds them."
---

# Events

## Events endpoint

- `path`: /platform/events
- `method`: GET

Centralized, queryable log of all domain events across the blueprint.
Supports REST polling as an integration pattern and provides permanent
audit history for all state transitions and significant data mutations.
Events are returned in ascending time order (oldest first) to support
cursor-based polling.

Defined in platform-openapi.yaml. The /platform prefix may be overlaid
by state partners to match their own conventions.

### Parameters

#### type

- `in`: query
- `description`: Filter by CloudEvents type. Supports prefix matching with a trailing
  wildcard (e.g., intake.*).
  Matches the `type` field in the CloudEvents envelope.
- `schema`:
  - `type`: string
- `example`:

  ```text
  intake.application.submitted
  ```

#### source

- `in`: query
- `description`: Filter by CloudEvents source — the domain that produced the event
  (e.g., /intake, /workflow). Matches the `source` field in the
  CloudEvents envelope.
- `schema`:
  - `type`: string
- `example`:

  ```text
  /intake
  ```

#### subject

- `in`: query
- `description`: Filter by CloudEvents subject — the entity ID the event pertains to
  (e.g., an application UUID). Because every domain uses the same subject
  for the same entity, filtering by subject returns a complete cross-domain
  timeline for that entity.
- `schema`:
  - `type`: string
  - `format`: uuid

#### traceid

- `in`: query
- `description`: Filter by W3C Trace Context trace ID extracted from the `traceparent`
  attribute. All events sharing a trace ID were causally triggered by the
  same root action, enabling full causal chain reconstruction in one query.
- `schema`:
  - `type`: string

#### start

- `in`: query
- `description`: Return only events at or after this timestamp (ISO 8601). Use as a
  polling cursor — store the `time` of the last received event and pass
  it as `start` on the next poll.
- `schema`:
  - `type`: string
  - `format`: date-time

#### end

- `in`: query
- `description`: Return only events before or at this timestamp (ISO 8601). Combined
  with `start`, supports bounded historical queries (e.g., all changes
  in a given day).
- `schema`:
  - `type`: string
  - `format`: date-time

#### limit

- `description`: Maximum number of events to return.
- `ref`: ./components/common-parameters.yaml#/LimitParam

#### offset

- `description`: Number of events to skip.
- `ref`: ./components/common-parameters.yaml#/OffsetParam

### Response

- `code`: 200
- `schema_suffix`: List
- `description`: Paginated list of CloudEvents envelopes, ordered by time ascending.
- `body`: Standard paginated list response (items, total, limit, offset, hasNext)
  where each item is a CloudEvents 1.0 envelope. The envelope schema is
  defined in platform-openapi.yaml#/components/schemas/Event.

### Notes

- The /events endpoint is read-only for consumers. Events are written
  internally by producers as state machine transitions and data mutation
  effects fire.
- Consumers should use `start` as a cursor for polling, advancing it to the
  `time` of the last event received on each poll.
- The same event types and payloads delivered here are published to broker
  topics in a pub/sub implementation. Moving from polling to pub/sub requires
  no changes to event schemas.
- The `subject` filter is the primary cross-domain correlation mechanism.
  The `traceid` filter reconstructs causal chains across domains.

## Event catalog

Every event a domain sends is documented in AsyncAPI, and nearly all of it
is generated. The build writes one `{domain}-events-asyncapi.yaml` for
each domain that sends or receives events, plus one
`{domain}-{api}-events-asyncapi.yaml` for each API a document in the
domain declares with `info.x-api`. Each is written beside its API's first
OpenAPI document and holds the created, updated and deleted events of
each resource its API writes, and every event the state machines attached
to its resources declare under `emits:`. Nobody writes these by hand, and a
hand-written channel for an event that is generated is a validation error.

### Hand written

A domain's own `*-asyncapi.yaml` holds only events nothing in the
contracts sends — an adapter's result, say — each marked as a placeholder
until the resource or state machine that sends it is declared.

### X events

Removed. OpenAPI's `x-events` repeated what AsyncAPI documents and nothing
read it; validation warns where it remains.

### Naming

{domain}.{resource}.{event} — see naming.md event_types.

### CloudEvents envelope

All blueprint events use the CloudEvents 1.0 envelope. Core attributes:

#### Attributes

- `specversion`
  - `value`: 1.0
  - `required`: true
- `id`
  - `description`: Unique event identifier (UUID). The publisher sets it when it makes
    the event, before sending it anywhere — whether that is a domain
    emitting its own event or a service such as the timer service
    publishing through POST /platform/events, which requires it. Keep
    `source` plus `id` unique for each distinct event, and send the same
    id again when retrying a publish, so the retry is the same event, not
    a second one (CloudEvents 1.0, id). A subscriber may treat two events
    with the same `source` and `id` as one.
  - `required`: true
- `type`
  - `description`: Fully qualified event type, {domain}.{resource}.{event}
  - `required`: true
- `source`
  - `description`: Domain base path (e.g., /intake, /workflow)
  - `required`: true
- `subject`
  - `description`: Entity ID the event pertains to (bare UUID)
  - `required`: true
- `time`
  - `description`: ISO 8601 timestamp when the event occurred
  - `required`: true
- `datacontenttype`
  - `value`: application/json
  - `required`: true
- `data`
  - `description`: Event payload; schema defined by the event's AsyncAPI channel
  - `required`: true
- `traceparent`
  - `description`: W3C Trace Context header (optional). Propagated from the triggering
    request or event. The trace ID component is stable across the full
    causal chain — every downstream event shares the same trace ID.
  - `required`: false
- `authtype`
  - `description`: CloudEvents Auth Context extension (optional). Principal type of the
    actor who triggered the event. Required when authid is present.
    Required for FTI-governed events per IRS Pub. 1075.
    Values: user, service_account, api_key, system, unauthenticated, unknown.
  - `required`: false
- `authid`
  - `description`: CloudEvents Auth Context extension (optional). Principal identifier
    (userId from JWT claims) of the actor who triggered the event. No PII —
    user ID only, not name or email. Required when authtype is present.
    Required for FTI-governed events per IRS Pub. 1075.
  - `required`: false
- `causationid`
  - `description`: CloudEvents Correlation extension (optional). The id of the event
    that caused this one, set when an event is emitted in reaction to
    another. Events caused by a request carry traceparent instead.
  - `required`: false
- `partitionkey`
  - `description`: CloudEvents Partitioning extension. The id of the aggregate the
    event belongs to; see event_ordering.
  - `required`: false

### Event ordering

Set partitionkey to the id of the aggregate the event belongs to: the
record that owns the others, as the application owns its members,
incomes and interviews. A subscriber handles events with the same key one
at a time, in the order they occurred, and finishes one before it takes
the next.

Rationale:

It keeps a subscriber from acting on stale data: two reactions to the
same application can't overlap or finish out of order. Changes to one
record from different sources, such as an action and a reaction, take
turns too (http.md, etags, one_change_at_a_time).

- `details`: packages/blueprint-core/docs/concepts/inter-domain-communication.md (Event ordering)

### Fact ownership

An event states one fact, published by whoever owns it. When two parties
each have a fact about the same thing, they're two events: a session's
adapter publishes line_finished, "the adapter finished this line"; the
transcript, which decides whether to keep it, records an entry, and its
entry's created event says "the transcript kept this line". A consumer
that needs what was kept listens for the keeper's event, not the
reporter's. Link the two by causation: the keeper's event names the
reporter's as its cause in causationid, as a reaction's events do, so a
consumer matches them without the keeper copying the reporter's key.

Rationale:

Only the owner of a record can say what happened to it. An event that
claims another party's outcome is a guess, wrong whenever that party
refuses.

- `details`: packages/blueprint-core/docs/concepts/inter-domain-communication.md (Who publishes an event)

### Published from outside

When something outside the server publishes events with publishEvent —
a running adapter in a browser, a partner's service — treat each as a
request that has to be checked, and give the publisher what it needs to
deliver reliably:

- The server accepts an event only from a publisher allowed to publish
  its type, for a subject it may act on: publishEvent requires sign-in,
  the caller's sign-in sets authtype and authid, and a
  guard on the reaction checks the subject (security.md,
  authorization, event_publishing).
- The server checks the data against the event's declared schema and
  refuses one that doesn't match with 422, naming the fields.
- The publisher sets partitionkey to the subject, so one subject's
  events are handled in order.
- The publisher keeps unsent events and retries them in order after a
  network error. Whatever keeps the result keeps it once, by a key the
  event carries: the transcript keeps a line once for its session and
  key.
- A refusal by whoever follows the event comes back as that party's own
  event, not as the publish's response: publishing answers only that the
  event was accepted. A publisher that needs to know follows the events.

Rationale:

A browser is no less trustworthy publishing an event than calling an
operation; the difference is that every type arrives through one
operation, so the checks an operation makes for itself have to be made
per event type instead.

- `details`: packages/blueprint-core/docs/concepts/inter-domain-communication.md (Events from outside the server)

### Type naming

- `pattern`: {domain}.{resource}.{event}

Name every event {domain}.{resource}.{event}: the domain as it is
declared, the resource that sends it in snake_case, and what happened in
snake_case. A timer's callback is named the same way, for the resource
whose machine declares the timer. Validation refuses any other shape
(event-name-shape).

Source:

Don't put a deployment's name into an event type. Which deployment sent
an event is its CloudEvents source: a state that shares a bus with other
systems gives the URL its events are from once, as events.source in its
set's blueprint.yaml (https://dss.ca.gov/), and each event's source is
that followed by its context (https://dss.ca.gov/intake). A subscriber
tells one state's events from another's by source.

Rationale:

CloudEvents gives an event's type to whoever defines it ("the
organization which defines the semantics of this event type") and its
source to where it happened ("the context in which an event happened"),
so a type is the same in every deployment, as Azure Event Grid's and
Amazon EventBridge's are. A type renamed per deployment would also miss
every place a contract names it as text, such as a metric's filter.

Examples:

```yaml
- intake.application.submitted
- workflow.task.created
- intake.application.review_reminder
```

### AsyncAPI channel naming

- `pattern`: {domain}.{entity}.{verb}

AsyncAPI channel names are the event types, {domain}.{resource}.{event},
and carry the state's prefix too when it sets one. The domain matches the API's x-domain
value; the entity is the resource's schema name in snake_case
(application_member); the verb is the action.

Examples:

```yaml
- intake.application.submitted
- intake.application.withdrawn
- workflow.task.created
- workflow.task.claimed
```

Note:

Channel names are the canonical identifier for a stream in the broker.

### Versioning

New fields may be added to an event payload without versioning.
Breaking changes (removed or renamed fields) introduce a new type
alongside the old one, published in parallel until all consumers migrate.

Example:

```yaml
- intake.application.submitted
- intake.application.submitted.v2
```

### Auto emit

Every REST resource emits three standard lifecycle events automatically.
These do not require any state machine declaration — the mock server emits
them for every POST, PATCH, and DELETE, regardless of whether a state
machine is defined. Each is named for the resource, `{domain}.{resource}.created`,
and the build generates its channel. A POST to a path that is no resource's
collection is a call, and a resource whose schema is the shared `Event` is
an event itself; neither emits a lifecycle event.

#### Events

| trigger | action | payload |
| --- | --- | --- |
| POST /resources | {resource}.created | Full resource snapshot (same shape as the main resource schema) |
| PATCH /resources/{id} | {resource}.updated | Field-level diff listing changed fields with before/after values |
| DELETE /resources/{id} | {resource}.deleted | null |

#### Payload schemas

- `created`: The resource itself, as its API's schema declares it.
- `updated`: The shared ResourceUpdatedEvent in the framework's defs/events.yaml.
- `deleted`: The shared ResourceDeletedEvent in the framework's defs/events.yaml.

#### Traceparent

W3C Trace Context propagation. Implementations must forward the
`traceparent` HTTP request header to all events emitted during that
request's lifecycle, including events from state machine transitions
and CRUD lifecycle effects triggered by the same call.

When no `traceparent` is present on the inbound request, the
implementation starts a trace, as W3C Trace Context has the first traced
service do, and every event that request causes carries it.

Clients that are already part of a trace include their `traceparent`,
so the trace continues end to end. The trace ID component is stable
across the full causal chain,
so filtering events by trace ID reconstructs the complete set of
operations triggered by a single originating request.

The `traceparent` attribute in CloudEvents follows the CloudEvents
Distributed Tracing extension specification.

x-data-classification Convention
