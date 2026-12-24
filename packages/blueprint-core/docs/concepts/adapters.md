---
description: "Why a system reaches an outside service through an adapter, who defines the adapter's contract, and how a running adapter works."
---

# Adapters

## Overview

An adapter connects a system to an outside service it doesn't control: a
rules engine, a legacy platform, a workflow product, a transcription service,
or any other backend with its own API. The adapter's contract is the interface
between the system and that service; whoever runs the adapter does whatever
translation is needed to meet it. The rules for writing one are in the
[adapter pattern](../patterns/adapter.md); this page explains why.

Adapters come in two kinds:

- **Request and answer:** a stateless HTTP service. Each call is one request
  and one answer, such as checking an address or scoring a payment for fraud.
- **Running:** the implementation of one resource, working over time with an
  outside service, such as a transcription session streaming audio to a
  transcription service. See [A running adapter](#a-running-adapter).

Whenever the system starts the work, it uses an adapter. The system calls
out, and its own contracts keep what comes back, so the outside service never
needs a credential to the system's environment or a path into it. Only an
outside party that starts work on its own, such as a partner sending in an
order, calls the system's API, as a client with a
[role of its own](identity-access.md#roles-in-state-machines).

Adapters are the main point where a system built from contracts meets the
services it buys or already runs.

## Who defines the adapter contract

A package, the team building the system, or the open source community can
define an adapter contract.

**A package defines the contract** when the subject matter fixes its shape
for everyone who uses the package, so it doesn't vary from one deployment to
the next. That holds for either kind of adapter. The transcription package
defines both:

- its credential service, `requestCredentials`, a stateless
  request-and-answer call: for the transcription service a request names, it
  answers with where to connect and a short-lived credential, with no effect
  on the system's data;
- its transcription session adapter, a running adapter, whose calls and events
  are the same whichever transcription service is behind it.

**The team building the system defines the contract** for integrations that
are complex, heavy with business rules, or tied to its own systems, such as a
workflow product whose process logic is specific to one organization. These
are too variable for a package to standardize, so nothing constrains the
request or response shape. The metadata passthrough and the base schemas
below are optional here, though recommended.

**The community can contribute contracts** for common third-party services,
such as cloud storage, document services and notification providers. An
adapter contract for a widely used vendor can be published as a package for
anyone to use, and so can an adapter implementation.

## Metadata passthrough

A request to an adapter can carry a `metadata` field, set by the contract that
makes the call. The caller sends it whenever the answer has to be matched to
one of its records. The adapter echoes it back unchanged in the response.

**The adapter must not read, change, or depend on `metadata`.** It's opaque
context the caller uses to match the response to its own records, such as
which record a result applies to, without telling the adapter what those
records are. See [context passthrough](../patterns/context-passthrough.md).

This means:

- The adapter doesn't need to understand the system's data model.
- The system's internal identifiers are never part of the adapter's contract.
- The adapter contract stays the same as the system's internal structure
  changes.

### Base schemas

Adapter request and response schemas extend the base schemas in the
framework's [`components/adapter.yaml`](../../base-contracts/components/adapter.yaml):

- **`AdapterRequest`** declares `metadata` as optional.
  `additionalProperties: true` lets a caller pass more context to the service
  behind the adapter.
- **`AdapterResponse`** declares `metadata` as required: what the request
  carried, unchanged, or an empty object when it carried none.

The simplest correct implementation:

```js
// Express handler example
app.post('/check-address', (req, res) => {
  const result = addressService.check(req.body.address);
  res.json({
    metadata: req.body.metadata ?? {},  // echo back unchanged
    valid: result.valid,
    normalized: result.normalized,
  });
});
```

## Calling an adapter from a state machine

A request-and-answer adapter's operations are called like any other, by
`operationId`, from a [state machine](behavioral-contract-dsl.md#calling-an-operation)
step. `bind` keeps the answer for the steps after it. Here an order's
`verify-address` action asks an address service whether the shipping address
is deliverable, and records the answer on the order:

```yaml
actions:
  - id: verify-address
    steps:
      - call:
          operationId: verifyAddress
          requestBody:
            payload:
              address: $object.shippingAddress
              metadata: {orderId: $object.id}
        bind: $check
      - set: {field: addressDeliverable, value: $check.deliverable}
```

[Routing](routing.md) decides what answers `verifyAddress` in each
environment: the vendor's service behind the adapter, or the mock server.

## Responsibilities

When a package defines the adapter contract, whoever implements the adapter:

1. Implements the contract the package defines.
2. Translates the request into whatever shape the outside service expects.
3. Translates the outside service's response into the contract's response
   shape.
4. Echoes `metadata` back unchanged.

The contracts that call the adapter do the rest. A [state machine](behavioral-contract-dsl.md)
step calls the adapter's operation by `operationId`, and the machine:

1. Builds the request from the system's records.
2. Sets `metadata` with what it needs to match the response.
3. Reads `metadata` from the response to update the right record.

When the team building the system defines the contract, it writes both sides.

## A running adapter

Some work doesn't fit one request and one answer. A transcription session
streams audio to a transcription service for as long as a conversation lasts:
it connects, gets text back line by line, loses the connection and gets it
back, and finishes when it's told to stop. The adapter for that service isn't
something the session asks a question of. It's how the session does its work,
so it's the session's implementation for that service.

A running adapter works in two directions:

- **Calls in.** The resource calls the adapter's operations to start, pause
  and stop it. They're in the adapter's contract, so an adapter can be
  written from the contract alone. Each answers at once (`202`), and the work
  goes on after.
- **Events out.** The adapter reports only by publishing the resource's own
  events, such as connected, a line finished, disconnected and ended, through
  the platform's `publishEvent` request
  ([how events are sent](inter-domain-communication.md#how-events-are-sent)).
  The resource declares them under `emits:` and subscribes to them under `on:`
  ([event model](behavioral-contract-dsl.md#event-model)), moving to the
  state each one reports. The adapter's own [AsyncAPI](https://www.asyncapi.com/)
  document, the standard format for describing events, lists what it sends: a
  `send` operation per event, each channel a `$ref` to the resource's
  generated one. So the events are described once, and the adapter's whole
  contract, calls in and events out, is in its own files.

Prior art: hexagonal architecture (ports and adapters, from Alistair
Cockburn). An application defines its own interfaces at its edges, called
ports. A *driving* port is how the outside uses the application, as an app
calls the session's start and stop. A *driven* port is how the application
uses the outside: an interface the application defines and calls, which an
adapter implements for one outside system, as the session's `startStream`,
`pauseStream` and `stopStream` are. In the classic pattern, a driven adapter
answers through the port's return values. Here the adapter reports by
publishing the application's events instead, because what it reports goes on
happening after the call returns.

The resource's API has no operations for the adapter. That API is what the
resource's clients call, such as an app starting and stopping a session, and
a report from the adapter is something that happened, not a request. Putting
reports on the API as actions mixes the two: the API lists operations no app
should call, and the adapter looks like an outside client of the thing it
implements.

### When to use one

Use a running adapter when both of these hold:

- **The work goes on after the call returns,** with the outside service.
- **The resource's state moves with what happens outside,** as a session's
  connected, disconnected and closed do.

The outside service can report many things as they happen, as a stream
reports each line heard, a dropped connection and the end; or one, as a long
job, such as a document read in the background, reports that it completed or
failed.

Use something else when:

| Situation | Use instead |
|---|---|
| One request and one answer | A request-and-answer adapter |
| The outside service already publishes events the system can receive | Subscribe to them under `on:`, with no adapter between |
| The adapter would have to keep data itself | Keep it in a resource that subscribes to the adapter's events, as the transcript keeps the lines |

### Keeping its events reliable

- **One resource's events stay in order:** the adapter puts the resource's
  id on each as the event's `subject`, the record it's about, and as its
  `partitionkey`, which keeps events with the same key in order
  ([event ordering](inter-domain-communication.md#event-ordering)).
- **A report published twice is kept once:** a report that may be published
  again after a network error carries a key, and whatever keeps it keeps it
  once by that key.
- **The resource moves even when the adapter can't be told:** when the
  resource reacts to something that already happened elsewhere, such as its
  transcript closed by someone else, and tells its adapter to stop, a failed
  call to the adapter doesn't stop the resource from moving to its new state.

What a running adapter publishes is a fact about the adapter, not about
anything it reports to: see [who publishes an event](inter-domain-communication.md#who-publishes-an-event).
When it runs outside the server, as in a browser, see
[events from outside the server](inter-domain-communication.md#events-from-outside-the-server)
and the [browser-to-vendor stream](browser-vendor-stream.md).

In demos and tests, the adapter doesn't have to exist. Either register stubs
on the [mock server](../../../blueprint-mock-server/docs/mock-server.md#http-stubs),
canned answers to the adapter's operations, and play the adapter by
publishing the resource's events, as the transcription scenarios do; or
answer its operations in the page with a reference adapter, a JavaScript
module that [routing](routing.md#code-that-answers) names as the code that
answers them. The test harness's Whisper adapter, which transcribes in the
browser with the open-source Whisper speech model, is one
([`packages/blueprint-harness/adapters/whisper.js`](../../../blueprint-harness/adapters/whisper.js)).

The transcription package's
[session adapter](../../../transcription/contracts/transcription-sessions-adapter-openapi.yaml)
is a running adapter. The credential service, declared in the same contract,
issues the short-lived credential it connects with.

## Contract artifacts

| Artifact | File |
|---|---|
| Base schemas | The framework's [`components/adapter.yaml`](../../base-contracts/components/adapter.yaml) |
