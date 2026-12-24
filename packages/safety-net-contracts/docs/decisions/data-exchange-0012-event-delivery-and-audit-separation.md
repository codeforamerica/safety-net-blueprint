---
description: "`/events` delivers results to subscribers; event store is the audit record; `/audit` endpoint deferred"
status: accepted
---

# Event delivery and audit separation

## Context and Problem Statement

How async results are delivered to calling domains, and how the audit record is maintained.

## Decision Drivers

- For sync calls, the full result is returned in the HTTP response — no event subscription needed.
- For async calls, the `call.completed` event is the delivery mechanism — calling domains subscribe and receive the full result payload inline. Querying an event store to retrieve async results is inconsistent with event-driven architecture.
- The event store retains all events as the immutable audit record, consistent with the platform CloudEvents approach.
- A separate `/audit` endpoint is additive and can be introduced later without breaking contract changes, once access control and retention requirements are defined.
- Result payloads contain PII and FTI. The blueprint marks sensitive fields with `x-data-classification` so adapters know which fields require regulatory safeguards. How states implement those safeguards (encryption, access control, log masking) is an infrastructure concern. See [Sensitive data in event payloads](../../../blueprint-core/docs/concepts/inter-domain-communication.md#sensitive-data-in-event-payloads).

## Considered Options

- **(A)** Separate result endpoint — calling domains fetch results from `GET /external-service-calls/{id}/result`; creates a second retrieval path alongside event delivery
- **(B)** Event store query — calling domains query `/events` for past results; inconsistent with event-driven subscription model
- **(C) ✓** Event delivery with deferred audit endpoint — `call.completed` event carries the full result payload; calling domains subscribe and receive results inline; event store is the audit record; `/audit` endpoint deferred until access control and retention requirements are defined

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
