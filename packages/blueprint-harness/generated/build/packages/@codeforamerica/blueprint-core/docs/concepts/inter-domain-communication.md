---
description: "What an event is and when to send one, and when one domain should call another instead."
---

# Events

An event is a message a [domain](domains.md) sends when something has
happened to one of its records, such as a support ticket being resolved:
`tickets.ticket.resolved`. The domain doesn't know who listens. Other domains
that care subscribe to it and react on their own, and adding a new subscriber
changes nothing in the domain that sends it.

Send an event when your domain has finished something and others may want to
react. Don't send one to ask another domain to do something, or when you need
an answer back: call that domain's API instead. That choice, a **command** or
an **event**, is the main decision when one domain needs another, and it
decides how tightly the two depend on each other and what each can rely on.
The rules for each are in the
[cross-domain communication pattern](../patterns/cross-domain-communication.md);
this doc explains why. How to name and shape events is in the
[events conventions](../conventions/events.md).

## Choosing a pattern

**Use a command when the calling domain needs a result to go on.**

A command is a direct, synchronous call to another domain's API. The caller
sends a request and uses the response before going on, so it depends on the
other domain's API contract, explicitly. Uploading a document and getting
back its id to attach to a ticket is a command.

**Use an event when announcing that something happened.**

An event is asynchronous. The sending domain's work is already done, and
others may react or not. A ticket being resolved is an event.

### The async command variant

Some interactions use both: a command starts work that takes a while, and an
event brings the result when it's ready. A payments domain asking an outside
payment service to charge a card works this way: the charge request is a
command, and the service's answer arrives later as an event. The caller
attaches its own record's id to the request as metadata, so it can match the
result to that record without a lookup; see
[context passthrough](../patterns/context-passthrough.md).

### Decision rule

> Does the calling domain need a result from the other domain to finish what
> it's doing? → Command. Is it announcing that its own state changed? → Event.

If neither fits, the interaction may be an async command.

### Reading another domain's data

When a domain only needs another domain's data, to show it, put it together,
or evaluate rules on it, it reads what that domain publishes in its OpenAPI
contract, never its storage. Domain-driven design calls the owner's side of
this an *open host service*: a domain publishes a stable way in for others,
in a published language they can depend on.

What's published is the domain's resources, and any composition it serves for
another domain's need:

- **The owner controls the shape.** When a reader needs data put together or
  reduced in a way the resources don't give, the owning domain serves a
  [composition](resource-composition.md) for it. The owner knows its own
  records and keeps the composition right when they change; a reader putting
  them together itself would break with every change.
- **The reader's need decides what's in it,** but the composition is named for
  what it holds, not for who reads it, so the owner doesn't depend on its
  readers and a second reader can use it.
- **The reader translates into its own model.** When the reader's terms
  differ, as a [ruleset](rules-contracts.md)'s inputs do, the reader maps what's
  published into its own terms in its own domain. Domain-driven design calls
  this an *anti-corruption layer*: when the owner changes, only the mapping
  changes, not the reader's model.

A reader that has to work when the owner is down, or reads too often or in
bulk to call each time, keeps its own copy instead, built from the owner's
events. CQRS (command query responsibility segregation) calls that copy a
*read model*.

### The cross-domain seeding variant

Sometimes one domain creates records in another, not to make it react, but
to fill in the second domain's records with data only the first holds at
that moment. That's acceptable only when both hold:

1. **The writing domain owns the data** at the time of the write. It isn't
   passing on data it got from somewhere else.
2. **The write is fire-and-forget.** The writing domain needs no result, so
   it doesn't come to depend on the other domain's answer.

Then a direct write is simpler than the alternative, an event the receiving
domain subscribes to and then reads back from the sender. For example, when
an order is placed, the orders domain creates the shipment in the shipping
domain, filled in with the order's items and address: orders owns that data
when the order is placed, and doesn't wait for shipping to answer. The write
goes through the shipping domain's operations, never its storage.

A domain that writes records into another and then waits for the result
breaks condition 2. A domain that writes data it got from a third domain
breaks condition 1. Neither is acceptable; use a command or an event instead.

## Domain events

### CloudEvents envelope

Every event uses the [CloudEvents 1.0](https://cloudevents.io/) envelope.
Its schema is `Event` in the framework's `base-contracts/defs/events.yaml`.
Its main attributes:

| Attribute | Description |
|-----------|-------------|
| `id` | Unique event id |
| `type` | `{domain}.{resource}.{event}`, the same in every deployment |
| `source` | Where the event happened: the set's `events.source` followed by the domain that sent it (`https://example.com/tickets`), or the domain alone (`/tickets`) when the set gives none. See [Settings](../guides/contract-sets.md#settings). |
| `subject` | The id of the record the event is about |
| `time` | When it happened |
| `data` | The event's data, whose shape each event declares |
| `traceparent` *(optional)* | [W3C Trace Context](https://www.w3.org/TR/trace-context/), carried from the request or event that caused it: a trace id, the same across the whole chain, and a parent id |
| `causationid` *(optional)* | [CloudEvents Correlation extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/correlation.md): the `id` of the event that directly caused this one, such as the timer event that made a ticket escalate. See [Event causation](#event-causation). |
| `partitionkey` *(optional)* | [CloudEvents Partitioning extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/partitioning.md): groups events that must be handled in order. See [Event ordering](#event-ordering). |
| `authtype`, `authid` *(optional)* | [CloudEvents Auth Context extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/authcontext.md): who caused the event. See [event actor provenance](identity-access.md#event-actor-provenance). |

### Event contracts

A domain's events come from two places:

- **Its OpenAPI document.** Every resource it writes sends a created, updated
  and deleted event, named for the resource, with nothing to declare.
- **Its [state machine](behavioral-contract-dsl.md).** It declares the other
  events its resource sends under `emits:`, each with the shape of its data,
  and reacts to events in `on:`. Records being created, fields changing, and
  [timers](timers.md) firing all arrive as named events in `on:`, like any
  other event; there are no special hooks for them. See
  [fully event-driven model](../decisions/behavioral-contract-dsl-0004-fully-event-driven-model.md).

The build generates the domain's AsyncAPI documents from these two, one
beside each API, so you don't write a domain's AsyncAPI by hand: to change a
package's events, overlay the OpenAPI document or state machine they come
from. An [adapter](adapters.md)'s AsyncAPI document is the exception: you
write it, to list the events the adapter sends.

### How events are sent

**1. Creating, updating and deleting**

Every resource sends three events when it's written, with nothing to declare:

| Request | Event | Data |
|---------|-------|------|
| `POST /resources` | `{domain}.{resource}.created` | The whole new record |
| `PATCH /resources/{id}` | `{domain}.{resource}.updated` | `{ changes: [{ field, before, after }] }` |
| `DELETE /resources/{id}` | `{domain}.{resource}.deleted` | `null` |

The `before` and `after` values in `updated` events let a subscriber react to
a particular change without reading the whole record.

**2. Declared in a state machine**

An action sends an event with an `emit:` step naming one its machine declares
under `emits:`. The step can add data, typically from the request
(`$request.*`), the record (`$object.*`) or the caller (`$caller.*`):

```yaml
emits:
  - id: resolved
    description: The ticket was resolved.
actions:
  - id: resolve
    transition: {from: open, to: resolved}
    steps:
      - emit:
          event: resolved
          data:
            resolvedById: $caller.id
```

The build gives the event its full type, here `tickets.ticket.resolved`.

Every event, however it's sent, goes into the
[platform](../platform.md)'s event log, where it can be read and followed as it
happens. Reading a record (`GET`) never sends an event.

**3. Published by a running adapter**

A [running adapter](adapters.md#a-running-adapter) is a resource's
implementation for one outside system. In the
[transcription package](../../../transcription/README.md), which keeps
transcripts of conversations as they happen, a transcription session has one
adapter for each speech-to-text service. It reports what happened by
publishing the resource's own events with the platform's `publishEvent`
operation, and the resource reacts to them in `on:`. Those events are
declared under the resource's `emits:` like any other, and the adapter's own
AsyncAPI document lists them as what it sends.

### Who publishes an event

An event states one fact, and whoever owns the fact publishes it. When two
parties each have a fact about the same thing, there are two events.

In the transcription package, a session's adapter publishes `line_finished`:
the adapter finished this line. The transcript decides whether to keep it and
adds an entry, and the entry's `created` event says the transcript kept it.
A screen that shows lines as they come follows `line_finished`. Anything that
needs what's on the record follows the entry. The entry's event names the
`line_finished` it came from as its cause (`causationid`), so the two can be
matched without a field of their own: link a reaction's result to what caused
it by causation, not by copying the cause's key.

Only the owner of a record can say what happened to it. If the adapter
published "added to the transcript", it would be wrong whenever the
transcript refused, after it closed for example. This also makes the write
eventually consistent: a line is reported before it's kept, and the gap
between is visible to anyone who looks.

### Events from outside the server

Most events are sent by the blueprint's own state machines and handlers, on
the server. A running adapter in a browser publishes from outside, through
the platform's `publishEvent`. The rules for that are in the
[events conventions](../conventions/events.md#published-from-outside); in
short:

- **Checks.** `publishEvent` requires sign-in like any domain API, and the
  server sets `authtype` and `authid` from the caller. Which records a caller
  may publish for is checked by the state machine reacting to the event: a
  guard can compare `this.authid`, where `this` is the event being reacted
  to, with a field the record keeps, such as who started the session.
- **Order.** The publisher sets `partitionkey` to the subject, so one
  subject's events are handled in order.
- **Retries.** The publisher retries events it couldn't send, in order, and
  whatever keeps the result keeps it once, by a key the event carries.
- **Hearing back.** Publishing answers only that the event was accepted; a
  refusal comes back as the owner's own event.

### Where the event bus runs

Contracts say *publish* and *subscribe*. Where the event bus runs is set by
[routing](routing.md), the same as where an operation runs. `publishEvent` is
an operation, routed like any other:

- **Everything that follows the event runs in the page,** on the mock server
  running inside the web page
  ([running the contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page)):
  the event bus is in the page too, and the event never leaves the browser,
  so there's no network round trip. The transcription package's demo works
  this way.
- **Something that follows it runs on a service:** the event goes to that
  deployment's event log, and the service's subscribers get it from there.
  A transcript kept on a server works this way.

A contract never names a bus in the page, because another deployment might
run the same resource on a server.

## The event log

The [platform](../platform.md) serves one log of every event at `/events`
(`listEvents`, `getEvent`, `publishEvent`), and a stream of new ones at
`/events/stream` (`streamEvents`, server-sent events). Like every platform
path, these are relative to the platform's address, `${PLATFORM_URL}`, such as
`http://localhost:1080/platform`, so the log is at `/platform/events` on the
mock server. The log serves two
purposes:

1. **Audit and history.** Message brokers keep events for a limited time and
   aren't built for queries by time range. The log is a record that can be
   queried however events are delivered.
2. **Delivery by polling.** A deployment without a message broker can have
   subscribers read the log, keeping their place with `offset`, instead of
   subscribing to a broker.

The query parameters are in the
[events conventions](../conventions/events.md#events-endpoint).

### Subscribing

A service that reacts to another domain's events reads them from the log in
one of two ways:

- **Polling.** Read the events of the types it handles, oldest first, and keep
  its place with `offset`, the number it has already read:

  ```
  GET /platform/events?type=tickets.ticket.resolved&offset=120
  ```

  A trailing `*` matches every type with that prefix: `type=tickets.*`.
- **The stream.** Connect to `/platform/events/stream`, with the same filters,
  and receive each event as it's sent, as server-sent events. After a dropped
  connection, reconnect with the last event's `id` in the `Last-Event-ID`
  header to get the events sent in between first; a browser's `EventSource`
  does this on its own. A server that can't hold a connection open answers
  `501`, and the service polls instead.

### Cross-domain correlation

Every event carries the id of the record it's about as its `subject`. By
default an event's subject is the id of the record that sent it. An event
about a record of another domain sets `subject:` on its `emit:` step to that
record's id, such as `subject: $object.orderId` for a ticket's event about an
order. One query then returns what happened to that record across domains:

```
GET /platform/events?subject=00000004-0000-4000-8000-000000000001
```

Filtering by `type` or `source` narrows it to one kind of event or one
domain.

#### Distributed tracing

An implementation carries the W3C Trace Context `traceparent` header from
each request it receives to every event sent while handling it, as the
`traceparent` attribute of the
[CloudEvents Distributed Tracing extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/distributed-tracing.md),
unchanged. It carries a trace id, the same across the whole chain, and a
parent id, the operation just before.

A client that's already part of a trace sends its `traceparent` header, so
the trace continues end to end. When a request has none, the implementation
starts a trace, as W3C Trace Context has the first traced service do, and
every event that request causes carries it. A client that doesn't trace
still gets its events grouped.

Every event caused by one request has the same trace id, so everything an
operation led to can be found by querying the log by `traceid`, or in a
tracing tool that reads OpenTelemetry.

#### Event causation

When an event is sent directly in response to another, its `causationid` is
the `id` of the event that caused it. Where `traceparent` links the whole
trace, `causationid` names the one event that caused this one.

Use it when a subscriber needs the immediate cause without reading the whole
trace. A ticket escalated by a timer carries the timer event's id in
`causationid`, so a subscriber can find the timer's details without the
escalation event repeating them.

`causationid` is optional, and set only when another event caused this one.
An event caused by a request has none; its `traceparent` links it.

#### Event ordering

A subscriber handles events with the same `partitionkey` one at a time, in the
order they happened; events with different keys needn't wait for each other.
This keeps a subscriber from acting on stale data. When an order's items
change twice in quick succession, a state machine recalculating its shipping
quote reacts to each change; if the two ran at once, the earlier one,
finishing last, could leave the quote for items that are no longer there.
With both changes under one key, the second waits for the first.

The CloudEvents Partitioning extension leaves the key to the sender. Choose
the id of the record that owns the others, the *aggregate* in domain-driven
design terms, so everything that must stay in order shares a key: for an
order, the order's id, for its items and payments as much as for the order
itself. Most brokers already deliver in order per key: a Kafka message key, an
SQS FIFO message group, an Azure Service Bus session. A subscriber must also
finish one event before it takes the next with the same key, rather than
taking them at once.

## URL structure

Every domain's API is served at an address of its own, which each
environment sets: the build gives each OpenAPI document one server,
`${TICKETS_URL}` for the tickets domain, and the environment's `.env` fills
it in, such as `http://localhost:1080/tickets`. A domain's paths are relative
to it, so `/tickets/{ticketId}` is
`http://localhost:1080/tickets/tickets/{ticketId}`. The platform's is
`${PLATFORM_URL}`.

Putting the domain in the address keeps it visible in logs, traces, gateway
routing rules and documentation, and path-based routing is how API gateways
usually send requests to services. To serve a domain somewhere else, change
its address in the environment; the paths within its API don't change. See
[Release](build-and-release.md#7-release).

## Event versioning

Publishing and subscribing couples domains through meaning: an event's data
shape is a contract. New fields can be added to an event without a new
version. A breaking change, a field removed or renamed, needs a new version.

A new version of an event is a new event: declare it under `emits:` with an
id of its own, such as `resolved_v2`, since an event's id is snake_case and
can't contain a dot. Its type is then `tickets.ticket.resolved_v2`:

```
tickets.ticket.resolved
tickets.ticket.resolved_v2
```

Both are sent side by side until every subscriber has moved; then the old one
is removed. A resource's created, updated and deleted events can't be
versioned this way: their data follows the resource's schema, so a breaking
change to them is a breaking change to the resource.

CloudEvents also has an optional `dataschema` attribute for linking to a
schema, such as in a schema registry. It keeps type names the same across
versions, which fits CloudEvents' design better, but needs a schema registry
or stable schema URLs to be useful.

## Delivery

Events can be delivered with or without a message broker, and the event
contracts are the same either way:

- **Polling the event log.** Senders write events to the log, and subscribers
  read `/events` on a schedule, keeping their place.
- **Publish and subscribe.** Senders publish to broker topics, and
  subscribers receive events as they happen. AWS EventBridge, SNS/SQS, Azure
  Service Bus and Google Cloud Pub/Sub can all carry CloudEvents. The event log
  stays, for audit queries.

Moving from polling to a broker changes only how events are delivered.

## Sensitive data in event payloads

Event data may contain regulated information. How you protect it in your
event infrastructure, such as encryption, access control and key management,
is up to your implementation; the contracts don't prescribe it.

What the contracts do is mark which fields are sensitive, so adapters and
infrastructure know what needs protecting. A schema field holding regulated
data is marked with `x-data-classification`: `pii` (personally identifiable
information), `phi` (protected health information), or a kind the set adds
itself. See
[x-data-classification](../conventions/extensions.md#x-data-classification).

Whoever runs the system is responsible for:

- protecting classified fields in event data, such as by encryption, access
  control and masking in logs;
- meeting the regulations that apply to the classifications present;
- making sure the event log and any broker meet those requirements.

## Design decisions

### Domain events — scope

Events cover both state changes and significant data changes within a state:
a state machine's declared events, and the created, updated and deleted events
every resource sends. Which other events to declare is decided per domain, by
what subscribers actually need.

Data change events carry more of the model than state change events, so
subscribers come to depend on their shape, and renaming or restructuring a
field breaks them. Evolve them by adding fields, version them when a change
breaks (see [Event versioning](#event-versioning)), and define their data
with the same shared types as the APIs. Adding a new event type breaks
nothing, so events can be added as they're needed.

### Audit trail pattern

The history of who changed what is kept once, from the events every domain
sends, rather than by each domain for its own records. The
[platform](../platform.md)'s event log holds every event, so a record's history
across domains is `GET /platform/events?subject={id}`, narrowed by `type`,
`source`, `traceid`, `start` and `end`. It works because the framework's
events are enough to rebuild a record: a create carries the whole record, and
an update each changed field's `before` and `after`. An action's changes to
its own record send no `updated` event, so an action that changes something
worth auditing sends one of its own with an `emit:` step. A deployment that
needs more, such as longer retention or its own reports, can run an audit
service that follows every domain's events. See the
[audit trail pattern](../patterns/audit-trail.md).

## Further reading

- [CloudEvents Specification](https://cloudevents.io/)
- [CloudEvents Extension Attributes](https://github.com/cloudevents/spec/blob/main/cloudevents/documented-extensions.md), including `traceparent`
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [AsyncAPI Specification](https://www.asyncapi.com/)
