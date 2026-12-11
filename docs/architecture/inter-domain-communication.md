# Inter-Domain Communication

The Safety Net Blueprint uses two distinct patterns for cross-domain communication: **commands** and **domain events**. Choosing the right pattern is a contract decision — it determines coupling, testability, and what consumers can rely on.

## Choosing a pattern

**Use a command when the calling domain needs a result to continue its own operation.**

A command is a direct synchronous API call. The caller sends a request and uses the response before proceeding. The relationship is explicit: the caller depends on the target domain's API contract. Commands are appropriate when the result must be known in the same request — uploading a document and receiving the document ID to attach to a verification record is a command.

**Use a domain event when notifying that something happened.**

A domain event is an async signal. The producing domain has no knowledge of who consumes it or what they do. Consumers subscribe and react independently; adding a new consumer requires no change to the producer. Domain events are appropriate when the producing domain's operation is already complete and others may optionally react — an application being submitted is a domain event.

**The async command variant**

Some interactions combine both patterns: a command initiates a long-running operation, and an async domain event delivers the result when it is ready. Data exchange verification calls use this variant — intake creates a service call (command), the external service responds asynchronously, and a domain event delivers the result when it arrives. The context passthrough pattern (see [API conventions](../conventions/)) is used to correlate the result event back to the originating record.

**Decision rule**

> Does the calling domain need a result from the other domain to complete its current operation? → Command. Is the calling domain notifying that its own state changed? → Domain event.

If neither fits cleanly, the interaction may be a candidate for the async command variant.

**Reading another domain's data** <a name="cross-domain-reads"></a>

When a domain only needs another domain's data — to show it, assemble it, or evaluate rules on it — it reads what that domain publishes in its OpenAPI contract, never its storage. Domain-driven design calls the owner's side of this an *open host service*: a domain publishes a stable way in for others, in a published language they can depend on.

What's published is the domain's resources, and any composition it serves for another domain's need. The split is deliberate:

- **The owner controls the shape.** When a reader needs data assembled or reduced in a way the resources don't give, the owning domain serves a [composition](cross-cutting/resource-composition.md) for it. The owner knows its own records and keeps the composition right when they change; a reader assembling them itself would break with every change.
- **The reader's need decides what's in it,** but the composition is named for what it holds, not for who reads it, so the owner doesn't depend on its readers and a second reader can use it.
- **The reader translates into its own model.** When the reader's vocabulary differs, as a ruleset's inputs do, the reader maps what's published into its own terms in its own domain. Domain-driven design calls this an *anti-corruption layer*: when the owner changes, the mapping absorbs it, and the reader's model doesn't change.

A reader that has to work when the owner is down, or reads too often or in bulk to call each time, keeps its own copy instead, built from the owner's domain events. CQRS calls that copy a *read model*.

**The cross-domain seeding variant** <a name="cross-domain-seeding"></a>

Some interactions require one domain to write records directly into another domain — not to trigger a reaction, but to seed the second domain's records with data only the first domain holds at that moment.

A cross-domain write is acceptable only when both conditions are met:

1. **The writing domain is authoritative** — the data being written is owned by the writing domain at the time of the write. It is not copying data it received from elsewhere; it is the original source.
2. **The write is fire-and-forget** — the writing domain does not need a result. No synchronous dependency is introduced.

When both conditions are met, a cross-domain write is simpler than the alternative (an event chain requiring the receiving domain to subscribe and query back). When either condition is absent, a cross-domain write creates coupling in the wrong direction and should not be used.

**Baseline example — Intake seeding Eligibility at submission:** At application submission, Intake creates the Determination and Decisions in the Eligibility domain, pre-populated with application data snapshots. Intake is authoritative for application data at that moment; the write is fire-and-forget (Intake does not wait for Eligibility to respond). Both conditions are met. See [Eligibility Decision 12](domains/eligibility.md#decision-12-who-creates-determination-and-decision-records).

**Reverse direction — Eligibility writing back to Intake:** Eligibility writing determination outcomes back to Application Member records (as a denormalized copy for caseworker-facing display) is also acceptable. Eligibility is authoritative for outcomes; the write is fire-and-forget. Both conditions are met.

**Counter-example:** A domain writing records into another domain and then subscribing to the result of that write violates condition 2. A domain writing data it received from a third domain violates condition 1. Neither is a cross-domain write — they are coupling in disguise.

---

## Domain Events

### CloudEvents envelope

All blueprint events use the [CloudEvents 1.0](https://cloudevents.io/) envelope. Key attributes:

| Attribute | Description |
|-----------|-------------|
| `id` | Unique event identifier |
| `type` | Event type — `{domain}.{resource}.{event}`, with the state's namespace in front when its set's `blueprint.yaml` sets `events.typePrefix` |
| `source` | Domain that produced the event — `/intake`, `/workflow`, etc. |
| `subject` | Entity ID the event pertains to |
| `time` | When the event occurred |
| `data` | Event payload (domain-specific) |
| `traceparent` *(optional)* | W3C Trace Context header propagated from the triggering request or event; carries a trace ID (stable across the full causal chain) and parent ID (immediate parent) |
| `causationid` *(optional)* | [CloudEvents Correlation extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/correlation.md). The `id` of the event that directly caused this one. Use when an event is emitted in direct response to another event — e.g., a task auto-resumed because a timer fired. Complements `traceparent`: `traceparent` covers the full distributed trace; `causationid` names the immediate parent event specifically. |
| `partitionkey` *(optional)* | [CloudEvents Partitioning extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/partitioning.md). Groups events that must be handled in order — see [Event ordering](#event-ordering). |
| `authtype` *(optional)* | CloudEvents Auth Context extension. Principal type of the actor who triggered the event. Required when `authid` is present. Values: `user`, `service_account`, `api_key`, `system`, `unauthenticated`, `unknown`. Required for FTI-governed events per IRS Pub. 1075. |
| `authid` *(optional)* | CloudEvents Auth Context extension. Principal identifier (userId from JWT claims) of the actor who triggered the event. No PII — user ID only, not name or email. Required for FTI-governed events per IRS Pub. 1075. |

State partners may overlay the `type` prefix to match their own namespace.

### Event contracts

Event contracts for each domain live in two artifacts:

- **OpenAPI spec** — every resource it writes sends a created, updated and deleted event, named for the resource, with no declaration needed
- **State machine** — declares the other events its resource sends under `emits:`, each with the shape of its data, and reacts to events in `on:`. Object creation, field changes, and timer callbacks all arrive as named events in the machine's `on:` subscriptions, the same as any other domain event — there are no special-cased hook types (`onCreate`/`onUpdate`/`onTimer`); see [Fully event-driven model](cross-cutting/behavioral-contract-dsl.md#decision-4-fully-event-driven-model).

The build generates the AsyncAPI documents from these two sources, one beside each API. State partners do not author AsyncAPI directly — they overlay the source artifacts and regenerate.

### Event emission model

Two complementary patterns determine when events are emitted:

**1. CRUD auto-emit (REST handlers)**

Every REST resource emits three lifecycle events automatically — no state machine declaration required:

| Trigger | Event action | Payload (`data`) |
|---------|-------------|------------------|
| `POST /resources` | `{object}.created` | Full resource snapshot |
| `PATCH /resources/{id}` | `{object}.updated` | `{ changes: [{ field, before, after }] }` |
| `DELETE /resources/{id}` | `{object}.deleted` | `null` |

The `before` and `after` values in `updated` events record field-level changes so consumers can react to specific mutations without fetching the full resource.

**2. Declarative state machine events (RPC transitions)**

Transitions declare their own events explicitly in the state machine YAML. Each `type: event` effect specifies the action verb and any payload fields to include — typically context values from `$request.*` or `$caller.*`:

```yaml
- type: event
  action: claimed
  data:
    assignedToId: $caller.id
```

All events — both auto-emitted and declarative — use the same `emitEvent()` utility, which constructs the CloudEvents envelope, persists it to the shared `/platform/events` log, and broadcasts it over the SSE stream.

The `type` field is always derived implicitly: `{domain}.{resource}.{event}`. There is no ambiguity about what constitutes a valid type — it always reflects a real operation on a real resource.

**What does not emit events**

- `GET` requests (read operations) never emit events — only state-changing operations do
- Events are not emitted by the state machine at creation time — the REST create handler handles this universally

**3. Published by a running adapter**

A [running adapter](cross-cutting/adapters.md#a-running-adapter) is a resource's implementation for one outside system, such as a transcription session's adapter for one transcription service. It reports what happened by publishing the resource's own events with `publishEvent`, which the resource follows under `on:`. Those events are declared under the resource's `emits:` like any other, and the adapter's own AsyncAPI document lists them as what it sends.

### Who publishes an event

An event states one fact, and whoever owns the fact publishes it. When two parties each have a fact about the same thing, there are two events.

A transcription session's adapter publishes `line_finished`: the adapter finished this line. The transcript decides whether to keep it, adds an entry, and the entry's `created` event says the transcript kept it. A screen that shows lines as they come follows `line_finished`. Anything that needs what's on the record follows the entry. The entry's event names the `line_finished` it came from as its cause (`causationid`), so the two can be matched without a field of their own: link a reaction's result to what caused it by causation, not by copying the cause's key.

Only the owner of a record can say what happened to it. If the adapter published "added to the transcript", it would be wrong whenever the transcript refused, after it closed for example. This is also what makes the write eventually consistent: a line is said before it's kept, and the moment between is visible to anyone who looks.

### Events from outside the server

Most events are published by the blueprint's own state machines and handlers, on the server. A running adapter in a browser publishes from outside, through the platform's `publishEvent`, and that brings four things to get right.

**Checks.** A browser publishing an event is no less trustworthy than a browser calling an operation, but the checks move. An operation checks its own caller and data. `publishEvent` takes every event type through one operation, so the server needs a rule for each type: who may publish it, and for which subjects ([`security.yaml`](../conventions/security.yaml), `event_publishing`). It sets `authtype` and `authid` from the caller's token and checks the data against the event's schema.

**Order.** The publisher sets `partitionkey` to the subject, so a subscriber handles one subject's events in order. The last line of a session reaches the transcript before the session's `ended` closes it.

**Retries.** The publisher keeps events it couldn't send and retries them in order. Whatever keeps the result keeps it once, by a key the event carries: the transcript keeps a line once for its session and the line's key.

**Hearing back.** Publishing answers only that the event was accepted. If the transcript refuses a line, that comes back as the transcript's own event, not as the response. A publisher that needs to know follows the events, as the session follows its transcript.

### Where the event bus runs

Contracts say *publish* and *subscribe*. Where the bus runs is [routing](../conventions/patterns/routing.yaml), the same as where an operation runs. `publishEvent` is an operation, routed like any other:

- **Everything that follows the event runs in the page:** the bus is an emitter in the page, and the event never leaves the browser. It's as fast as an SPA's own events. The explorer's transcription demo works this way.
- **Something that follows it runs on a service:** the event goes to the state's event log, and the service's subscribers get it from there. The transcript on a state's server works this way.

A contract never names an emitter in the page, because another deployment might run the same resource on a server.

---

## `/events` Endpoint

The blueprint exposes a centralized `/events` endpoint as a queryable event log. It serves two purposes:

1. **Audit and history** — brokers have retention limits and aren't designed for time-range queries. The `/events` endpoint provides a permanent, queryable record regardless of how events are delivered in real time.
2. **Polling-based delivery** — states not yet running a message broker poll `/events` in place of broker subscriptions.

### Cross-domain correlation

Every event carries the entity ID as the CloudEvents `subject`. Because every domain uses the same subject for the same entity, a single query returns a complete cross-domain timeline:

```
GET /events?subject=00000004-0000-4000-8000-000000000001
```

Filtering by `type` or `source` narrows results to a specific domain or event kind.

#### Distributed tracing

Conforming implementations must propagate the W3C Trace Context `traceparent` header from each inbound HTTP request to every event emitted during that request's lifecycle. The `traceparent` value is included as a CloudEvents extension attribute (per the [CloudEvents Distributed Tracing extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/distributed-tracing.md)) and must not be modified — it carries a trace ID (stable across the full causal chain) and a parent span ID (the immediate parent operation).

Clients that are already part of a trace send their `traceparent` header, so the trace continues end to end. When an inbound request carries no `traceparent`, the implementation starts a trace, as W3C Trace Context has the first traced service do, and every event that request causes carries it. A client that does not trace still gets its events grouped.

The trace ID is stable across the entire chain — every event emitted from a single HTTP request shares the same trace ID, so the complete causal trail for any operation is recoverable by filtering events on `traceparent` prefix or by querying an OTLP-compatible backend.

#### Event causation

When an event is emitted directly in response to another event, producers set the `causationid` extension attribute to the `id` of the triggering event. This is distinct from `traceparent`: `traceparent` links the entire distributed trace; `causationid` names the specific event that caused this one.

Use `causationid` when a consumer needs to identify the immediate trigger without parsing the full trace — for example, a task auto-resumed by a timer carries the timer event ID in `causationid`, allowing a subscriber to look up the original timer context without domain-specific payload fields in the workflow event.

`causationid` is optional. Producers set it only when the event is causally linked to another event. Events triggered by direct user action (HTTP requests) do not set `causationid` — use `traceparent` for those.

#### Event ordering

A subscriber handles events with the same `partitionkey` one at a time, in the order they occurred; events with different keys need not wait for each other. This is what keeps a subscriber from acting on stale data. When a household's incomes change twice in quick succession, an interview's state machine re-evaluates its flags for each change — and if the two re-evaluations ran at once, the earlier one, finishing last, could propose a suggestion the later one had just cleared. With both changes under one key, the second waits for the first.

The CloudEvents Partitioning extension leaves the key to the producer. Choose the id of the record that owns the others — the aggregate, in domain-driven design terms — so that everything that must stay in order shares a key: in intake, the application, for its members, incomes and interviews as much as for itself. Most brokers deliver in order per key already: a Kafka message key, an SQS FIFO message group, an Azure Service Bus session. A subscriber must also finish one event before it takes the next with the same key, rather than taking them concurrently.

---

## URL Structure

Every domain API uses a domain-prefixed base path declared in the `servers` entry of its OpenAPI spec:

| Domain | Base path |
|--------|-----------|
| Intake | `/intake` |
| Workflow | `/workflow` |
| Platform (events, search) | `/platform` |

Domain identity is explicit in every URL — in logs, traces, gateway routing rules, and documentation. Path-based routing is the standard pattern for API gateways.

Prefixes are declared in the `servers` entry of each OpenAPI spec and can be overlaid by state partners. A state that prefers `/shared` over `/platform`, or `/benefits/intake` over `/intake`, changes the `servers` entry and regenerates — no paths within the spec change.

---

## Event Versioning

Pub/sub creates semantic coupling — payload shape is a contract. New fields may be added to an event without versioning. Breaking changes (removed or renamed fields) require a new version.

The `.v2` suffix convention on the event type is common (used by Confluent, AWS EventBridge, and others) and keeps the version visible in routing rules and logs:

```
intake.application.submitted
intake.application.submitted.v2
```

Both types are published in parallel until all consumers have migrated. The old type is then retired.

CloudEvents also includes an optional `dataschema` attribute for linking to a schema definition (e.g., a schema registry URL). This keeps type names stable across versions and is more aligned with the CloudEvents design intent, but requires a schema registry or stable schema URLs to be useful.

---

## Implementation Path

The target architecture is pub/sub with CloudEvents messages. Most implementations won't start there.

**Step 1 — REST polling on `/events`:** Producers write events to the `/events` store directly. Consumers poll the endpoint on a schedule, tracking position with a cursor. When a broker is in place, producers publish to broker topics and polling is replaced by subscriptions; the `/events` endpoint remains for audit queries.

**Step 2 — Pub/sub:** Producers publish to broker topics; consumers subscribe and receive events in real time. AWS EventBridge, SNS/SQS, Azure Service Bus, and Google Cloud Pub/Sub all support CloudEvents natively. Migration from Step 1 requires no event contract changes — only the delivery mechanism changes.

---

## PII in event payloads

Event payloads may contain PII, FTI (Federal Tax Information), or PHI (Protected Health Information). How states safeguard this data in their event infrastructure is an implementation concern, not a blueprint contract concern — the blueprint does not prescribe an encryption mechanism, access control policy, or key management approach.

The blueprint's responsibility is to mark which fields are sensitive so that adapters know what requires protection. Schema fields carrying regulated data are annotated with `x-data-classification` (see [conventions/extensions.yaml](../conventions/extensions.yaml)). Classifications: `pii`, `fti`, `phi`.

States are responsible for:
- Applying appropriate safeguards to classified fields in event payloads (encryption, access control, log masking)
- Meeting regulatory requirements for the classifications present in their deployment (IRS Pub. 1075 for `fti`, HIPAA for `phi`)
- Ensuring their event store and broker infrastructure meets those requirements

---

## Design Decisions

### Domain events — scope

**Status:** Decided: publish as needed

**What's being decided:** Whether to limit events to lifecycle state transitions only, or also publish events for significant data changes within a stable state.

**Considerations:**
- Salesforce CDC automatically publishes externally accessible change events for any enabled object via the Pub/Sub API — a genuine CDC subscription model. Cúram and Pega both require explicit developer instrumentation per event (outbound SOAP calls or Kafka publish steps wired into flows); they do not offer automatic data mutation event streams.
- Transition events have stable, minimal payloads. Data mutation events carry more model detail and require more care to evolve.
- The main governance concern with data mutation events is **semantic coupling**: consumers depend on the event payload shape; renaming or restructuring fields is a breaking change. Mitigations: additive-only payload evolution, event type versioning (`v1`/`v2`), a schema registry, consumer-driven contract testing, or defining event schemas using the same canonical types as the API specs (already overlayable in the blueprint).
- Adding a new event type is additive and non-breaking — events can be introduced per-domain as integration needs emerge, without a blanket upfront decision.

**Decision:** Both transition and data mutation events are supported. Which specific events to emit is determined per-domain based on real integration needs, governed by the schema evolution practices above.

---

### Audit trail pattern

**Status:** Decided: cross-cutting audit domain

**What's being decided:** How changes to resource data made during active case processing are tracked — and whether each domain owns its own audit trail or delegates to a shared cross-cutting domain.

**Considerations:**
- All major vendors implement audit internally — Cúram versions each evidence update; Pega's case audit framework captures who changed what and when; Salesforce uses field history tracking. None delegate to a separate audit domain, but all are monolithic systems where the concept doesn't exist. The blueprint's domain separation creates the opportunity to do this differently.
- **Option A/B (audit per domain)**: Each domain with mutable data independently implements audit logic — duplicated across intake, case management, eligibility, etc.
- **Option C (cross-cutting audit domain)**: Audit logic lives once; all domains get the same treatment; cross-domain queries ("all changes by this caseworker this week") are possible from one place. Requires mutation events to carry enough payload to reconstruct version history — either the full record at each point (fat events, easy to compare) or changed fields with before/after values (thin events, smaller payloads, audit domain reconstructs state by replaying). Salesforce CDC uses the thin approach.

**Decision:** Cross-cutting audit domain — domains emit mutation events (see CRUD auto-emit above); a dedicated audit domain subscribes and maintains version history across all domains. Cross-domain audit queries are possible from one place without domain-specific implementation.

---

## Further Reading

- [ADR: Inter-Domain Communication](../decisions/inter-domain-communication.md)
- [CloudEvents Specification](https://cloudevents.io/)
- [CloudEvents Extension Attributes](https://github.com/cloudevents/spec/blob/main/cloudevents/documented-extensions.md) — including `traceparent`
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [AsyncAPI Specification](https://www.asyncapi.com/)
