---
description: "Connect to a system you don't control through an adapter that implements a contract."
---

# Adapter

## Summary

Code a consumer runs between the blueprint and a system it doesn't control — a rules engine, a legacy platform, a vendor — implementing a contract so the blueprint never depends on the system's own API. Whenever the consumer starts the work, the consumer calls out through an adapter and its own contracts keep the results; the system outside never calls into the consumer. Most adapters answer one request at a time; a running adapter works over time for one resource, as its implementation, and reports by publishing that resource's events.

## Use when

- The consumer starts work with a system outside it, which a consumer runs or buys. Use an adapter every time: the system answers the adapter, so it needs no credential to the consumer's environment and no path into it.
- For a request-and-answer adapter: each call is one request and one answer, with no effect on the blueprint's own data.
- For a running adapter: a resource's work goes on over time with the system outside — a stream, a call, a long-lived connection — the system produces results and changes as they happen, such as lines heard, a dropped connection or the end, and the resource's state follows them, as a transcription session's does.
- For a long job that ends in one result, such as a document read in the background: a running adapter whose resource follows the job's completed or failed event.
- The system holds a secret the blueprint and the page shouldn't, such as a vendor's key.

## Don't use when

- The other side is another blueprint domain.
  - `use_instead`: The cross-domain communication pattern (patterns/cross-domain-communication.yaml).
- The browser and a vendor exchange a live stream.
  - `use_instead`: The browser-to-vendor stream pattern (patterns/browser-vendor-stream.yaml), which builds on a running adapter.
- The system outside starts the work on its own, such as a partner submitting an application or a vendor sending a new wage record.
  - `use_instead`: It calls the consumer's API as a client, with a role of its own that allows only the operations it needs.
- The system already publishes events the blueprint can receive.
  - `use_instead`: Subscribe to them under on:, with no adapter between.
- A running adapter would have to keep data itself.
  - `use_instead`: Keep it in a resource that follows the adapter's events, as the transcript keeps the lines a session's adapter publishes.

## Rules

- Define the contract in the blueprint when the call is stateless and the data shape is well constrained across consumers, as program rules make it; otherwise the consumer defines it.
- Put the contract beside the API it serves, named for it with -adapter, as eligibility-adapter-openapi.yaml, transcription-sessions-adapter-openapi.yaml.
- Call it from a state machine step by operationId.
- Send metadata on every request and have the adapter echo it back unchanged, without reading it (patterns/context-passthrough.yaml); build requests on the adapter base schemas.
- Keep a request-and-answer adapter stateless: one request, one answer. Settings that don't change between calls are the adapter's own configuration, not request fields.
- For a running adapter, the resource calls the adapter's operations — start, pause, stop, or to hand it more work — and the adapter reports only by publishing the resource's own events with publishEvent, declared under the resource's emits. List what it sends in the adapter's own AsyncAPI document, \<api>-adapter-asyncapi.yaml, marked x-relationship external, with a send operation per event whose channel is a $ref to the resource's generated channel. The resource follows them under on:. Give the adapter no operations on the resource's API: that API is what the resource's consumers call, and a report from the adapter is something that happened, not a request.
- A running adapter's operations answer at once (202) and the work goes on after; describe on its start operation which events it publishes and when, so an adapter can be written from the contract alone.
- A running adapter puts the resource's id on every event it publishes as subject and partitionkey, so one resource's events stay in order, and gives each report a key when it may be published again after a network error, so whatever keeps it keeps it once.
- A running adapter's resource is the consumer's, and keeps the state of the work: at least running, closed and failed, and whatever else the connection needs, as a transcription session's connecting, connected and disconnected. The adapter keeps nothing; what's worth keeping is another resource's record, as the lines are the transcript's.
- A running adapter's resource records who started it (startedById). The adapter runs as that caller, and the resource accepts the adapter's events only when that caller published them.
- Give a running adapter's work an idle timeout, after which it closes itself, as a transcript closes after its profile's idleTimeout.
- Keep the system's secret in the consumer's credential service. An adapter running in a browser connects with a short-lived credential it issues (patterns/browser-vendor-stream.yaml).
- Let routing decide where an adapter runs: a consumer's service, or a handler module in the page (patterns/routing.yaml).
- When the resource follows something that already happened elsewhere — its record closed by someone else — and tells its adapter, catch a failed call to the adapter and follow anyway.
- In demos and tests, answer it with an HTTP stub on the mock, or in a page with a routing handler. For a running adapter, stub its operations (202) and play the adapter by publishing the resource's events, as the transcription scenarios do; or answer its operations in the page with a reference adapter routed as a handler module, as the harness site's Whisper adapter is (packages/blueprint-harness/explorer/adapters/whisper.js).
- Name a running adapter's operations for what the resource asks of it, a verb and the work: startStream, pauseStream, stopStream (naming.md, operation_ids).
- Ship a reference implementation of an adapter when the other side is a common vendor service that many consumers use the same way, such as Amazon Transcribe or Textract, so a consumer can run one rather than write one. Don't ship one when the other side is a consumer's own system, such as its rules engine or a legacy platform; nothing about it carries over between consumers. Either way the contract is the authority, and the consumer runs the adapter and holds its secrets.
- Put a reference adapter in the package for its capability, beside the code that runs in the page, under a ./server entry point a page never imports. Name entry points that do different jobs by the job, ./client and ./server; ./browser, as in core and the mock, means the same API built to run in a browser.

## Example

The eligibility adapter, beside eligibility, answers one request at a time. The transcription session adapter is a running adapter: the session calls its startStream, pauseStream and stopStream; it publishes the session's connected, disconnected, failed, line_updated, line_finished and ended; and the credential service's requestCredentials issues a transcription service's short-lived credential.

## Rationale

packages/blueprint-core/docs/concepts/adapters.md
