---
description: "Connect to an outside service you don't control through an adapter that implements a contract."
---

# Adapter

## Summary

An adapter is code between your system and an outside service it doesn't control, such as a vendor's service, a rules engine or an older system. It implements a contract, so the rest of the system depends on that contract, never on the outside service's own API. When your system starts the work, it calls out through an adapter and keeps the results in its own records; the outside service never calls in. Most adapters answer one request at a time. A running adapter works over time for one resource, as that resource's implementation, and reports by publishing the resource's events.

## Use when

- Your system starts work with an outside service, whether you run it or buy it. Use an adapter every time: the outside service only answers the adapter, so it needs no credential to your system's environment and no path into it.
- The outside service needs a secret that your system's other parts and the browser shouldn't hold, such as a vendor's key.

## Don't use when

- The other side is another domain of your system. Instead: The [cross-domain communication pattern](cross-domain-communication.md).
- The browser and a vendor exchange a live stream. Instead: The [browser-to-vendor stream pattern](browser-vendor-stream.md), which builds on a running adapter.
- The outside service starts the work on its own, such as a partner sending in an order. Instead: It calls your system's API as a client, with a role of its own that allows only the operations it needs.
- The outside service already publishes events your system can receive. Instead: Subscribe to them under [`on:`](../concepts/behavioral-contract-dsl.md#event-model), with no adapter between.
- A running adapter would have to keep data itself. Instead: Keep it in a resource that follows the adapter's events, as the transcript keeps the lines a session's adapter publishes.

## Choose

Is each call one request and one answer, with no effect on your system's own data? Use a request-and-answer adapter. Does a resource's work go on over time with the outside service, such as a stream, a call or a long-lived connection, with results and changes arriving as they happen (lines heard, a dropped connection, the end) and the resource's state following them? Use a running adapter. A long job that ends in one result, such as a document read in the background, is a running adapter too: its resource follows the job's completed or failed event.

## Rules

- Define the contract in a package when the subject matter fixes its shape for everyone who uses the package, as it does for a stateless request-and-answer call, or for the [transcription package](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md)'s running session adapter, whose calls and events are the same whichever transcription service is behind it. Otherwise the team building the system defines it. See [who defines the adapter contract](../concepts/adapters.md#who-defines-the-adapter-contract).
- Put the contract beside the API it serves, named for it with `-adapter`, as `transcription-sessions-adapter-openapi.yaml` is beside `transcription-sessions-openapi.yaml`.
- Call it from a state machine [step](../concepts/behavioral-contract-dsl.md#function-model) by `operationId`.
- Build a package's adapter contract on the base schemas `AdapterRequest` and `AdapterResponse`; for a contract the team defines they're optional, but recommended. `AdapterRequest` declares `metadata` as optional: send it whenever the answer has to be matched to a record. `AdapterResponse` requires it, echoed back unchanged, and the adapter never reads it ([context passthrough](context-passthrough.md)).
- Keep a request-and-answer adapter stateless: one request, one answer. Settings that don't change between calls are the adapter's own configuration, not request fields.
- For a running adapter, the resource calls the adapter's operations to start, pause or stop it, or to hand it more work, and the adapter reports only by publishing the resource's own events with `publishEvent`, declared under the resource's [`emits:`](../concepts/behavioral-contract-dsl.md#event-model). List what it sends in the adapter's own AsyncAPI document, `{domain}-{api}-adapter-asyncapi.yaml` (`transcription-sessions-adapter-asyncapi.yaml`), marked `x-relationship: { type: external }`, with a `send` operation per event whose channel is a `$ref` to the resource's generated channel. The resource follows the events under `on:`. Give the adapter no operations on the resource's API: that API is for the resource's clients, such as an app, and a report from the adapter is something that happened, not a request.
- A running adapter's operations answer at once (`202`) and the work goes on after. Describe on its start operation which events it publishes and when, so an adapter can be written from the contract alone.
- A running adapter puts the resource's id on every event it publishes as `subject` and `partitionkey`, so one resource's events stay in order. It gives each report a key when it may be published again after a network error, so whatever keeps the report keeps it once.
- A running adapter's resource belongs to your system and keeps the state of the work: at least a state for while it runs, `closed` and `failed`, plus whatever else the connection needs, as a transcription session's `connecting`, `connected` and `disconnected`. The adapter keeps nothing; what's worth keeping goes in another resource, as the lines go in the transcript.
- A running adapter's resource records who started it (`startedById`). The adapter runs as that caller, and the resource accepts the adapter's events only when that caller published them.
- Give a running adapter's work an idle timeout, after which it stops, as a transcription session stops when its transcript closes after the profile's `idleTimeout`.
- When an adapter runs in a browser, keep the outside service's secret in a credential service that whoever runs the system runs, and have the adapter connect with a short-lived credential the credential service issues ([browser-to-vendor stream](browser-vendor-stream.md)).
- Let [routing](routing.md) decide where an adapter runs: on a server, or as a handler module in the page.
- When the resource follows something that already happened elsewhere, such as its transcript closed by someone else, and tells its adapter, catch a failed call to the adapter and follow anyway.
- In demos and tests, answer the adapter with an [HTTP stub](../../../blueprint-mock-server/docs/mock-server.md#http-stubs) on the mock server, or in a page with a routing handler. For a running adapter, stub its operations (`202`) and play the adapter by publishing the resource's events; or answer its operations in the page with a reference adapter routed as a handler module, as the blueprint repository's test harness does with its [Whisper adapter](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/adapters/whisper.js).
- Name a running adapter's operations for what the resource asks of it, a verb and the work: `startStream`, `pauseStream`, `stopStream` ([operation IDs](../conventions/naming.md#operation-ids)).
- Ship a reference implementation of an adapter when the other side is a common vendor service that many systems use the same way, such as a cloud transcription or document-reading service, so a team can run one rather than write one. Don't ship one when the other side is one organization's own system, such as its rules engine or an older platform; nothing about it carries over to other systems. Either way the contract is the authority, and whoever runs the system runs the adapter and holds its secrets.
- Put a reference adapter in the package that defines its contract, under a `./server` entry point in its `package.json` `exports`, which a page never imports, so its server code and secrets never reach a browser.

## Example

The transcription package's session adapter contract has both kinds. The session adapter is a running adapter: the session calls its `startStream`, `pauseStream` and `stopStream`, and the adapter publishes the session's `connected`, `disconnected`, `failed`, `line_updated`, `line_finished` and `ended` events. The credential service, declared in the same contract, is a request-and-answer adapter: its `requestCredentials` issues a short-lived credential for a transcription service.

## Rationale

[Adapters](../concepts/adapters.md)
