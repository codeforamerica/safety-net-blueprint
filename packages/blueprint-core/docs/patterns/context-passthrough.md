---
description: "Attach metadata to a request so its result can be matched to the record that started it."
---

# Context passthrough

## Summary

Metadata a domain attaches to a record in another domain, or to an adapter request, so the result that comes back later can be matched to the record that started the work without a lookup. The other side keeps the metadata and returns it unchanged, without reading it.

## Use when

- A domain starts something in another domain or an [adapter](adapter.md), and the result comes back later, as an event or an answer, and has to be matched to the domain's own record.
- The other side shouldn't know or depend on the caller's records.

## Don't use when

- The answer comes back in the same request.
  - `use_instead`: Nothing; the caller already has its record.
- The other domain needs the value to do its own work.
  - `use_instead`: A real field in that domain's contract.

## Rules

- For an adapter, build the request on `AdapterRequest` and the response on `AdapterResponse`, from blueprint-core's base schemas: the request carries `metadata`, and the adapter echoes it back unchanged in the response.
- For another domain, give the resource that does the work a `metadata` field, an object the domain stores and never reads, and put it, unchanged, in the data of the events that bring the result.
- Key the metadata by domain name, one namespace each, with the domain's own fields nested inside, never as dotted keys at the top: `{ "orders": { "orderId": "ord-123" } }`.
- Change only your own namespace; never merge into or touch another domain's. When several domains set metadata on the same record, give each a way to write only its own, such as `PUT /charges/{chargeId}/metadata/{domain}` to replace one namespace and `DELETE` to remove it.
- Don't read, change or depend on another domain's namespace.
- Read it back in the reaction to the result event, through the nested path. In a reaction, the event is `this`. In a condition, such as a guard or an `if:` step, which is written in [CEL](https://cel.dev/) (see [expressions](../concepts/behavioral-contract-dsl.md#expressions)), write `this.data.metadata.orders.orderId`. In a value a step passes on, such as a call's parameter, write `$this.data.metadata.orders.orderId`.

## Example

An orders domain asks a payments domain to charge for an order, creating a charge with `metadata: { orders: { orderId } }`. The charge goes through a payment service and finishes later. Payments sends `payments.charge.completed` with the charge's metadata in its data; the orders domain's reaction reads the order's id from `$this.data.metadata.orders.orderId` and marks that order paid.

## Rationale

[Events: the async command variant](../concepts/inter-domain-communication.md#the-async-command-variant), and [metadata passthrough](../concepts/adapters.md#metadata-passthrough) for adapters
