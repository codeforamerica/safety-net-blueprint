---
description: "How to name and shape events, which ones to declare, and the platform's event log that holds them."
---

# Events

How to name, shape and declare the events a domain sends, and the
platform's event log that holds them.

## Events endpoint

Every contract set gets the platform's event log from the framework, in
[platform-events-openapi.yaml](../../base-contracts/domains/platform/platform-events-openapi.yaml).
It holds every event every domain sends, as CloudEvents 1.0 envelopes, and
is served at the platform's address (`${PLATFORM_URL}`), such as
`/platform/events`. Read events from it by polling, or follow its stream;
send an event from outside the server by publishing it here.

- `GET /events` (`listEvents`): the events, oldest first, paged with
  `limit` and `offset`. Filter by the CloudEvents attributes `type`,
  `source` and `subject`; by `traceid`, the trace id in `traceparent`; by
  `causationid`, the event that caused it; and by `start` and `end`, the
  first and last `time` to include. It also takes `q`, a search, and `sort`
  (`time`, `type` or `source`).
- `POST /events` (`publishEvent`): records an event and sends it to the
  domains that listen for it; answers `201` with the event. See
  [Published from outside](#published-from-outside).
- `GET /events/stream` (`streamEvents`): the events as Server-Sent Events,
  filtered by `type`, `source` and `subject`. To pick up after a dropped
  connection, send the last event's `id` in `Last-Event-ID`; the stream
  sends the events after it first, and answers `410` when the log no
  longer has that one. A server that can't hold a connection open answers
  `501`, and readers poll `GET /events` instead.
- `GET /events/{eventId}` (`getEvent`): one event.

The response is the shared list shape (`items`, `total`, `limit`,
`offset`, `hasNext`), and each item the framework's `Event`
([defs/events.yaml](../../base-contracts/defs/events.yaml), `#/$defs/Event`).

### Rules

- To poll, pass the `time` of the last event you received as `start` on
  the next request.
- To follow one record across domains, filter by `subject`: every domain
  uses the same subject for the same record. To follow what one request
  caused, filter by `traceid`; to find the events one event caused, by
  `causationid`.
- Keep an event's type and data the same whether it's read from the log or
  from a message broker, so moving from polling to a broker changes no
  event schema.

## Event catalog

Every event a domain sends is described in AsyncAPI, and nearly all of it
is generated. The build writes one `{domain}-events-asyncapi.yaml` for each
domain that sends or receives events, plus one
`{domain}-{api}-events-asyncapi.yaml` for each API a document in the domain
declares with [`info.x-api`](extensions.md#x-api). Each is written beside
its API's first OpenAPI document and holds the created, updated and deleted
events of each resource its API writes, and every event the state machines
attached to its resources declare under `emits:`. Don't write these by hand;
validation refuses a hand-written channel for an event that is generated
(`channel-generated`).

### Hand-written

Write a domain's own `*-asyncapi.yaml` only for events nothing in the
contracts sends, such as an adapter's result. Once a resource or a state
machine sends one, remove its hand-written channel. Declare each such event
in one document: validation refuses an event type that two hand-written
documents declare, in two files or two packages (`duplicate-channel`), and
names both. Refer to a channel another document declares with `$ref`.

## CloudEvents envelope

Send every event as a CloudEvents 1.0 envelope, the framework's `Event`
([defs/events.yaml](../../base-contracts/defs/events.yaml), `#/$defs/Event`).

### Attributes

Every event has these:

- `specversion`: always `1.0`.
- `id`: a unique id (a UUID). Set it when you make the event, before
  sending it anywhere, whether a domain is sending its own event or a
  service, such as the timer service, is publishing with `publishEvent`.
  The schema requires it; the mock fills one in when a published event has
  none. Keep `source` plus `id` unique for each distinct event, and send
  the same id again when retrying a publish, so the retry is the same
  event, not a second one (CloudEvents 1.0, id). A subscriber may treat two
  events with the same `source` and `id` as one.
- `type`: the event's type, `{domain}.{resource}.{event}`
  ([Type naming](#type-naming)).
- `source`: the domain the event happened in, as a path (`/tickets`), or,
  when the set gives `events.source`, that URL followed by the domain's
  name.
- `subject`: the id of the record the event is about (a bare UUID).
- `time`: when the event happened (ISO 8601).
- `datacontenttype`: always `application/json`.

Add these when they apply:

- `data`: the event's payload, whose schema the event's AsyncAPI channel
  declares. A deleted event has none.
- `traceparent`: W3C Trace Context, carried from the request or event that
  caused this one ([Traceparent](#traceparent)).
- `causationid` (CloudEvents Correlation extension): the id of the event
  that caused this one, when an event is sent in reaction to another. An
  event caused by a request carries `traceparent` instead.
- `authid` (CloudEvents Auth Context extension): the id of whoever
  triggered the event, the user id from their sign-in. Only the id, never a
  name or an email address.
- `authtype` (CloudEvents Auth Context extension): the kind of principal
  that triggered it: `user`, `service_account`, `api_key`, `system`,
  `unauthenticated` or `unknown`. Set it whenever you set `authid`.
- `partitionkey` (CloudEvents Partitioning extension): see
  [Event ordering](#event-ordering).

### Event ordering

Set `partitionkey` to the id of the record the event belongs with: the
record that owns the others, as a ticket owns its comments, so a comment's
events carry its ticket's id. A subscriber handles events with the same key
one at a time, in the order they happened, and finishes one before it takes
the next.

This keeps a subscriber from acting on stale data: two reactions to the
same ticket can't overlap or finish out of order. Changes to one record
from different sources, such as an action and a reaction, take turns too
([One change at a time](http.md#one-change-at-a-time)). See
[Event ordering](../concepts/inter-domain-communication.md#event-ordering).

## Publishing

### Fact ownership

Publish an event only for something that happened to a record you own.
When two parties each know something about the same thing, they're two
events: a payment provider's adapter publishes `payment_captured`, "the
provider took this payment"; the order, which decides whether to accept
it, records a payment, and the payment's created event says "the order
recorded this payment". A consumer that needs what was recorded listens
for the recorder's event, not the reporter's.
Link the two by causation: the recorder's event names the reporter's as
its cause in `causationid`, as a reaction's events do, so a consumer
matches them without the recorder copying the reporter's key.

Only the owner of a record can say what happened to it. An event that
claims another party's outcome is a guess, wrong whenever that party
refuses. See
[Who publishes an event](../concepts/inter-domain-communication.md#who-publishes-an-event).

### Published from outside

When something outside the server publishes events with `publishEvent`,
such as a running adapter in a browser or a partner's service, treat each
as a request that has to be checked, and give the publisher what it needs
to deliver reliably:

- Accept an event only from a publisher allowed to publish its type, for a
  subject it may act on. In a deployment, `publishEvent` requires sign-in,
  the caller's sign-in sets `authtype` and `authid`, and a guard on the
  reaction checks the subject
  ([Event publishing](security.md#event-publishing)). The mock accepts a
  caller who isn't signed in, and marks the event
  `authtype: unauthenticated`.
- Check the data against the event's declared schema, and refuse an event
  that doesn't match with 422, naming the fields. The mock checks only that
  the event has `specversion` and `type`.
- Have the publisher set `partitionkey` to the subject, so one subject's
  events are handled in order.
- Have the publisher keep unsent events and retry them in order after a
  network error. Whatever keeps the result keeps it once, by a key the
  event carries: the order records a payment once for the provider's
  payment id.
- Send a refusal by whoever follows the event as that party's own event,
  not as the publish's response: publishing answers only that the event
  was accepted. A publisher that needs to know follows the events.

A browser is no less trustworthy publishing an event than calling an
operation; the difference is that every type arrives through one
operation, so the checks an operation makes for itself have to be made per
event type instead. See
[Events from outside the server](../concepts/inter-domain-communication.md#events-from-outside-the-server).

## Naming

See also [Event types](naming.md#event-types).

### Type naming

Name every event `{domain}.{resource}.{event}`: the domain as it is
declared, the resource that sends it in snake_case, and what happened in
snake_case. Name a timer's callback the same way, for the resource whose
machine declares the timer. Validation refuses any other shape
(`event-name-shape`). It also accepts a namespace ahead of the domain, for
an event another organization defines; the build never adds one. And it
accepts `.v` and a number after the event, for a hand-written channel of an
event versioned that way; version your own events as
[Versioning](#versioning) says.

```yaml
- tickets.ticket.created
- tickets.ticket.resolved
- tickets.ticket.first_response_deadline   # a timer's callback
```

Don't put a deployment's name into an event type. Which deployment sent an
event is its CloudEvents `source`: a system that shares a message bus with
others gives the URL its events are from once, as `events.source` in its
set's `blueprint.yaml` (`https://example.org/`), and each event's `source`
is that followed by its domain (`https://example.org/tickets`). A
subscriber tells one deployment's events from another's by `source`.

CloudEvents gives an event's type to whoever defines it ("the organization
which defines the semantics of this event type") and its source to where
it happened ("the context in which an event happened"), so a type is the
same in every deployment, as Azure Event Grid's and Amazon EventBridge's
are. A type renamed per deployment would also miss every place a contract
names it as text, such as a metric's filter.

### AsyncAPI channel naming

Address each AsyncAPI channel by its event type: the domain as the API's
`x-domain` declares it, the resource's schema name in snake_case
(`TicketComment` → `ticket_comment`), and the event in snake_case. The
channel address is the stream's name in a message broker.

```yaml
- tickets.ticket.resolved
- tickets.ticket.reopened
- tickets.ticket_comment.created
```

### Versioning

Add fields to an event's payload without a new version. For a breaking
change, such as a field removed or renamed, declare a new event under
`emits:`, its id the old one's followed by `_v2`, and send it alongside the
old one until every consumer has moved. An event's id is snake_case, so it
can't take a `.v2` suffix.

```yaml
- tickets.ticket.resolved
- tickets.ticket.resolved_v2
```

A resource's created, updated and deleted events can't be versioned: their
data follows the resource's schema, so a breaking change to them is a
breaking change to the resource.

## Lifecycle events

Every REST resource sends three lifecycle events, with or without a state
machine: the mock server sends one for every POST, PATCH and DELETE. Each
is named for the resource, `{domain}.{resource}.created`, and the build
generates its channel. A POST to a path that is no resource's collection is
a call, and a resource whose schema is the shared `Event` is an event
itself; neither sends a lifecycle event.

| trigger | event | data |
| --- | --- | --- |
| POST /resources | `{domain}.{resource}.created` | The whole record, in the resource's schema |
| PATCH /resources/{id} | `{domain}.{resource}.updated` | The framework's `ResourceUpdatedEvent`: the fields that changed, each with its value before and after |
| DELETE /resources/{id} | `{domain}.{resource}.deleted` | None; the framework's `ResourceDeletedEvent` has no fields |

`ResourceUpdatedEvent` and `ResourceDeletedEvent` are in
[defs/events.yaml](../../base-contracts/defs/events.yaml).

### Traceparent

Forward the `traceparent` request header to every event sent while
handling the request, including those from state machine transitions and
lifecycle events. When a request has none, start a trace, as W3C Trace
Context has the first traced service do, and give it to every event the
request causes. Clients that are already part of a trace send their
`traceparent`, so the trace continues end to end. Its trace id is the same
across the whole chain, so filtering events by trace id finds everything
one request caused. The `traceparent` attribute follows the CloudEvents
Distributed Tracing extension.
