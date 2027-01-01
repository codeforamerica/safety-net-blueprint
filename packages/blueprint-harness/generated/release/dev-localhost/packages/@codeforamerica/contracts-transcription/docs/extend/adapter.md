---
description: "Write an adapter that connects transcription to a speech service."
---

# Connect another speech service

An adapter connects a transcription session to one speech service, in the
staff member's browser. Write one for each
[speech service](../administer/configuring.md#add-a-speech-service) your
profiles use. How the parts fit together is in
[Transcription's parts and where they run](../administer/architecture.md).

## Write an adapter

1. Create a JavaScript file, such as `adapters/our-service.js`. You can start
   from the example project's
   [`whisper.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/adapters/whisper.js),
   which needs no outside service or account.
1. Export `startStream`, `pauseStream` and `stopStream`:

   ```js
   // Each gets the session's request and { params, publish, call }, and returns a response.
   export async function startStream(request, { publish, call }) {
     const { sessionId, transcriptId, metadata } = await request.json();
     // Connect to the service (call('requestCredentials') if it needs a key), then report it:
     await publish('session.connected', { transcriptId }, { subject: sessionId });
     return Response.json({ metadata: metadata ?? {} }, { status: 202 });
   }
   ```

1. Publish the session's events as things happen
   ([What an adapter reports](#what-an-adapter-reports)).

## Send sessions to your adapter

1. In each environment's folder, open or create `routing.yaml`
   ([Say where calls go](../../../blueprint-core/docs/guides/releasing.md#5-say-where-calls-go)):

   ```yaml
   # environments/staging/routing.yaml
   routing:
     - operation: [startStream, pauseStream, stopStream, requestCredentials]
       match: { provider: our-service }   # sessions whose profile uses your service
       handler: ../../adapters/our-service.js
   ```

## What an adapter reports

An adapter publishes these events, each with the session's id as its subject:

| Event | When |
|---|---|
| `connected` | The service is ready. After a reconnect, `gap` says how long the connection was down, so the transcript marks the time it missed. |
| `line_updated` | A line is still being transcribed, and its words can change. |
| `line_finished` | A line is done. The transcript saves it. |
| `disconnected` | The connection dropped, and the adapter is reconnecting. |
| `failed` | The adapter gave up. `reason` says why. |
| `ended` | The session stopped, after the last line. |

If the service needs a key, get a short-lived one with `requestCredentials`,
from a credential service you run on a server, so the secret stays there. Get
a new one before it expires and after reconnecting.

Each event's full description is in `transcription-sessions-state-machine.yaml`.
