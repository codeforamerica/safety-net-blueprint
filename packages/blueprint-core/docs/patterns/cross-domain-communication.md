---
description: "Choose how one domain reaches another: a command, an event, an async command or a read."
---

# Cross-domain communication

## Summary

How one [domain](../concepts/domains.md) reaches another: a command when it needs an answer to go on, a domain event when it's announcing its own change, an async command when the answer takes longer than a request, seeding when it fills in another domain's records with data only it holds and needs nothing back, and a read of what the other domain publishes when it needs that domain's data.

## Use when

- One domain needs another to do something, to know something happened, or to read its data.

## Don't use when

- The work stays inside one domain.
  - `use_instead`: The domain's own [state machine](../concepts/behavioral-contract-dsl.md) [steps](../concepts/behavioral-contract-dsl.md#function-model), and a call by path to its own records.
- The other side is a service outside your system, such as a vendor's service or a rules engine you run.
  - `use_instead`: The [adapter pattern](adapter.md).
- The browser and a vendor exchange a live stream.
  - `use_instead`: The [browser-to-vendor stream pattern](browser-vendor-stream.md).

## Choose

Does the calling domain need a result from the other domain to finish what it's doing? Use a command. Is it announcing that its own state changed? Use a domain event. Does it need a result that takes longer than one request? Use an async command. Is it creating records in the other domain, filled with data only it holds at that moment, and needs nothing back? Use seeding. Does it only need the other domain's data? Read what that domain publishes.

## Options

### command

#### Summary

A synchronous call from one domain to another's operation.

#### Use when

- The caller can't finish its operation without the other domain's answer, such as uploading a document and needing its id to attach to a ticket.

#### Don't use when

- The caller is only announcing something happened.
  - `use_instead`: A domain event.
- The answer takes longer than one request, such as an outside service's.
  - `use_instead`: An async command.

#### Rules

- Call the other domain's operation by its `operationId`, not by method and path, so [routing](routing.md) follows the call when that domain runs elsewhere. A call by path is for a machine's own domain's records; `blueprint-validate` warns about one into another domain.
- Depend on the other domain's OpenAPI contract, which is the versioned, explicit dependency.

### domain_event

#### Summary

An asynchronous signal a domain sends when its own state changes.

#### Use when

- The domain's operation is already complete, and other domains may react or not, such as a ticket resolved or an order placed.

#### Don't use when

- The sender needs an answer back.
  - `use_instead`: A command, or an async command.
- The event would tell another domain what to do.
  - `use_instead`: A command, to that domain's operation.

#### Rules

- Declare it in the sending machine's [`emits:`](../concepts/behavioral-contract-dsl.md#event-model); the build generates the domain's events AsyncAPI document from it, and the event's data schema is the contract.
- Name it for the resource that sends it ([event types](../conventions/naming.md#event-types)). The sender knows nothing of its subscribers; adding one changes nothing in the sender.
- React to it in the receiving machine's [`on:`](../concepts/behavioral-contract-dsl.md#event-model).

### async_command

#### Summary

A command that starts something long-running, with a domain event bringing the result.

#### Use when

- The work crosses a system boundary or takes time, such as a charge through a payment service.

#### Don't use when

- The answer comes back within the request.
  - `use_instead`: A command.

#### Rules

- Start it with a command, and react to the result event in `on:`.
- Carry what the caller needs to find its own record in the call's metadata ([context passthrough](context-passthrough.md)), so the result event can be matched without a lookup.

### seeding

#### Summary

One domain creating records in another, filled with data only it holds at that moment.

#### Use when

- The writing domain owns the data it writes at the time of the write, rather than passing on data it got from a third domain.
- The write is fire-and-forget; the writer needs no result.

#### Don't use when

- The writer needs a result, or reacts to what the other domain does with the records.
  - `use_instead`: A command, or an async command.
- The data came from a third domain.
  - `use_instead`: A domain event the receiving domain reacts to.

#### Rules

- Create the records through the other domain's operations, by `operationId`; never write its storage.

#### Example

When an order is placed, the orders domain creates the shipment in the shipping domain, filled with the order's items and address.

### read

#### Summary

Reading another domain's data through what it publishes: its resources, or a composition it serves for that need.

#### Use when

- A domain needs another domain's data to show it, assemble it or evaluate rules on it, and changes nothing there.

#### Don't use when

- The reader has to work when the other domain is down, or reads it too often or in bulk to call each time.
  - `use_instead`: A copy the reader keeps, built from the other domain's domain events (what CQRS calls a read model).
- The reader needs the other domain to change something.
  - `use_instead`: A command.

#### Rules

- Read only what the other domain publishes in its OpenAPI contract: its resources, or its compositions. Never read its storage.
- When the reader needs the data put together or reduced in a way the resources don't give, the owning domain serves a [composition](composition.md) for it. The owner controls the shape; the reader's need decides what's in it.
- Name that composition for what it holds, not for who reads it, such as `orderSummary`, not `shippingView`, so the owner doesn't depend on its readers and a second reader can use it.
- When the reader's own model differs from what the owner publishes, map it in the reader's domain (an anti-corruption layer); for example, a ruleset whose inputs use its own terms is mapped in the `inputs:` of the `evaluate:` step that runs it. The owner doesn't reshape its data into the reader's terms.
- Call it by `operationId`, like a command, so routing follows the call.

## Example

An async command: the orders domain creates a charge in the payments domain, a command that starts the work. The payment service answers later, and `payments.charge.completed`, a domain event, brings the result, which the orders domain matches to its order by the metadata it set.

## Rationale

[Events](../concepts/inter-domain-communication.md)
