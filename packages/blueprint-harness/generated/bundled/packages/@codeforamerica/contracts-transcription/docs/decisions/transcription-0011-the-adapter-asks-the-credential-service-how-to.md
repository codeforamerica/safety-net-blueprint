---
description: "Where to connect, a short-lived credential and the settings to send, named as OAuth names a token response"
status: accepted
---

# The adapter asks the credential service how to stream, in one shape for every service

## Context and Problem Statement

The session adapter streams audio from the page
straight to the transcription service
([Decision 3](transcription-0003-audio-never-passes-through-the-blueprint.md)), which
takes a credential the page must not hold for long; so what the server hands
the adapter decides which services a deployment can use without changing the
contracts.

How each service lets a browser stream to it, from its own
documentation, November 2026:

| Service | What the server gets | How the browser presents it | How long it lasts |
|---|---|---|---|
| [Amazon Transcribe](https://docs.aws.amazon.com/transcribe/latest/dg/streaming-setting-up.html) | A presigned WebSocket URL, with the language and audio format signed into it | The URL is the credential | At most 5 minutes to connect |
| [Google Cloud Speech-to-Text](https://docs.cloud.google.com/speech-to-text/docs/streaming-recognize) | Nothing: streaming is gRPC only, which a browser cannot open | Through a server the organization runs ([Decision 12](transcription-0012-a-service-a-browser-cant-reach-gets-an.md)) | — |
| [Google Gemini Live](https://aistudio.google.com/docs/live-api/ephemeral-tokens) | An ephemeral token | `access_token` query parameter | 1 minute to connect, 30 to use |
| [Azure AI Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short#authentication) | A token, and the region it works in | An argument to Azure's SDK, the only browser client | 10 minutes, renewed during a session |
| [OpenAI Realtime](https://developers.openai.com/api/reference/resources/realtime/subresources/client_secrets/methods/create) | A client secret | A bearer header (WebRTC) or a WebSocket subprotocol | Up to 2 hours, reusable |
| [ElevenLabs Scribe](https://elevenlabs.io/docs/api-reference/tokens/create) | A single-use token | `token` query parameter | 15 minutes, consumed on use |
| [Deepgram](https://developers.deepgram.com/reference/auth/tokens/grant) | `access_token` and `expires_in` | A WebSocket subprotocol | 30 seconds to an hour |
| [AssemblyAI](https://www.assemblyai.com/docs/streaming/api-spec/generate-streaming-token.md) | A token | `token` query parameter | At most 10 minutes to connect |
| [Speechmatics](https://docs.speechmatics.com/get-started/authentication) | A temporary key | `jwt` query parameter | 1 minute to a day |
| [Gladia](https://docs.gladia.io/chapters/live-stt/getting-started) | A session URL with its token | The URL is the credential | Resumable at the same URL |

## Decision Drivers

- Every service fits four things: where to connect, a credential unless the
  URL carries one, how long it lasts, and settings the adapter sends when it
  connects. Which settings are fixed when the credential is issued and which
  are sent on connecting varies by service, so the settings the server chose
  travel with the answer.
- Each service frames audio and results its own way, so the page needs an
  adapter per service whatever the server answers. The adapter knows where its
  service wants the credential; the answer doesn't need to say.
- OAuth 2.0's token response ([RFC 6749 §5.1](https://www.rfc-editor.org/rfc/rfc6749#section-5.1))
  names a credential and its lifetime, and Deepgram returns exactly those
  names. Nothing standard names where to connect or the settings to send.
- A credential lifetime relative to now (`expires_in`) doesn't depend on the
  page's clock agreeing with the server's.
- Issuing a credential is about reaching one service, which is the adapter's
  business. Neither the session nor the transcript needs to know a credential
  exists.

## Considered Options

- **(A)** The page holds the service's key. Anyone with the page has it.
- **(B)** An operation per service, answering in that service's own shape. A
  new service is a contract change.
- **(C) ✓** One operation on the credential service, answering in
  one shape for every service: the service, the protocol (`websocket` or
  `webrtc`), the URL, the credential as `accessToken` and `tokenType` with
  `expiresIn`, and `connectionParameters`. The request says the audio format the adapter will send, which a service may
  sign into the credential.

## Decision Outcome

Chosen option: C.

OAuth's names, with its meaning and in the blueprint's camelCase.
The operation is `requestCredentials`, `POST /credentials`, in
`transcription-sessions-adapter-openapi.yaml`. The adapter
calls it, routed to the server, when it starts, again to renew a
credential, and again to reconnect. It answers `200`: nothing is stored, and
each call issues a fresh credential. It requires the caller's sign-in, since a
credential spends the organization's account with the service.

The request takes what any service needs to issue a credential:

- the service, its model and the languages, which the session reads from the
  transcript and its profile and passes to `startStream`. The adapter maps the
  languages to what its service takes — one, a list, or none to detect — and
  answers `422` naming the problem when it can't, rather than start a
  transcript in the wrong language;
- the audio the adapter will send: its encoding, named as Google Cloud
  Speech-to-Text names them, which fix the bit depth; its sample rate; and how
  many channels it has. More than one channel means the service tells speakers
  apart by channel, one that it does by voice — a line must name its speaker,
  and Amazon Transcribe signs which into its URL. The adapter, which is
  specific to its service, captures audio in a format that service accepts,
  and the request reports it;
- the protocols the adapter speaks, of which the credential service picks one, so an
  adapter is never handed a protocol it doesn't know;
- `metadata`, echoed back, as every adapter does.

Settings that don't change from one call to the next — a region, a custom
vocabulary, redaction — are the credential service's own configuration. Each of these
grows without breaking: a new service is a registry entry and an adapter, a
new setting an optional field. A credential that isn't a token — Amazon's
temporary keys for its SDK, through a Cognito identity pool — can be added the
way protocols are, offered only to an adapter that says it handles one; a
presigned URL covers Amazon Transcribe without it, giving the adapter one
stream rather than keys. The contract is versioned as every API is
(`packages/blueprint-core/docs/conventions/http.md`), not in its messages.

Calling again is how the adapter renews a credential, whenever a service
needs one: Azure's lasts ten minutes and is replaced during a session, so its
adapter asks again before `expiresIn` runs out. Where the settings go is the
adapter's to know, as where the credential goes is: most services take
`connectionParameters` on connecting, and Speechmatics in its first message.

Why the adapter asks, not the session: the session has nothing to do with a
credential except pass it along, and a renewal or a reconnect would then be a
round trip through the session for something only the adapter uses. The
adapter and its credential service are for one service, and the call between
them stays between them.

## More Information

From [transcription](../transcription.md).
