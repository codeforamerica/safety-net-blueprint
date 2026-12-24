---
description: "Let the browser stream live to a vendor while the system keeps the result."
---

# Browser-to-vendor stream

## Summary

The browser streams directly to a vendor, for something live such as speech, while the system keeps the result. A session resource in the page tracks the connection; its [running adapter](adapter.md) streams to the vendor and reports by publishing the session's events; a record on the server keeps the finished results; and a credential service issues short-lived credentials for the vendor. In the [transcription package](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md), the session is the transcription session and the record is the transcript.

## Use when

- The browser and a vendor exchange a live, continuous stream, such as audio, video or a real-time conversation, where delay matters.
- The raw stream shouldn't pass through the server, for its delay or cost, or because the system shouldn't hold it.
- What's kept is a result derived from the stream, such as text, not the stream itself.
- The connection belongs to one browser tab and doesn't need to outlive it.
- The vendor issues browsers short-lived credentials, or whoever runs the system runs a server the browser can reach in front of a vendor it can't.

## Don't use when

- One request and one answer, such as checking a fact with an outside authority. Instead: A request-and-answer [adapter](adapter.md).
- Processing content already stored, such as an uploaded document or a recording transcribed after the fact. Instead: A server-side adapter that reads the stored content.
- The raw stream has to be kept or audited. Instead: Stream through your own server, and keep it there.
- The connection has to outlive the tab, or continue with no page open. Instead: A session on the server, not in the page.

## Rules

- Define a session resource, with a [state machine](../concepts/behavioral-contract-dsl.md), designed to run in the page. Keep it there with [routing](routing.md): route the domain to the server except the session's API, so the record goes to the server. No contract says where it runs.
- Give the session's API only what the app does: start, pause, resume and stop. The page calls only those, and follows the session's events.
- Make the session's adapter for each vendor a [running adapter](adapter.md): the session calls it to start, pause and stop streaming; it streams to the vendor and reports by publishing the session's events, which the session follows: connected, disconnected, failed, each draft (a result still being revised, such as a line the vendor may still change) and each finished result, and ended. The adapter never calls the session or the record.
- Define a record resource on the server that keeps the finished results, such as a transcript. Have it follow the finished results itself, under [`on:`](../concepts/behavioral-contract-dsl.md#event-model), and keep each once. The session's [actions](../concepts/behavioral-contract-dsl.md#state-machine-files--state-machineyaml) call the record's operations by `operationId`, so routing carries those calls to the server; the adapter's events reach the record wherever routing sends `publishEvent`.
- Keep only finished results on the server. Drafts are events nothing keeps. Tie each draft to its finished result with a key the adapter gives, by which the record keeps the result once.
- Issue the vendor's credential from a credential service, which whoever runs the system runs and which holds the vendor's secret, as a short-lived credential in one shape for every vendor. The adapter asks for it, and the vendor's secret never reaches the page.
- Let the adapter get its credential and open the connection itself, and publish connected when it opens: only the adapter knows whether it did. Between start and connected the session is connecting, so a connection that fails to open has somewhere to land.
- For a vendor a browser can't reach, write an adapter for it like any other. Whoever runs the system runs a server in front of the vendor, and how the adapter talks to that server is the adapter's own business. Define no contract for it: the session sees the same calls and events either way.
- Name the session's states from a standard for a connection's states where one fits, such as the states of a WebRTC connection (WebRTC is the browser standard for live audio and video). Give an action, the state it leads to and the event it sends one shared word, such as `stop` and `stopping` ([state machine names](../conventions/naming.md#state-machine-names)).
- When the user pauses recording, stop the stream to the vendor, not only what's kept: disconnect, and connect again to resume. Stay connected only when the vendor holds state the conversation needs that a new connection would lose, such as a voice agent's memory of the call. Then send no audio, keep the connection alive the vendor's way, and still move the session to paused, so the record shows the audio stopped.
- Draw the flow so it shows where each part runs: the page, the server and the vendor.

## Example

Transcription, in the transcription package: the transcription session, the transcript and the transcription session adapter. See [how the parts work together](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md#how-the-parts-work-together) and its [key design decisions](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md#key-design-decisions) 3 and 11 to 17.

## Rationale

[Browser-to-Vendor Stream](../concepts/browser-vendor-stream.md)
