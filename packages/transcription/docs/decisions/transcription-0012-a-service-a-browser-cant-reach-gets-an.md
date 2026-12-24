---
description: "Google, a self-hosted model, or any service an organization fronts itself; how the adapter reaches it is the adapter's business"
status: accepted
---

# A service a browser can't reach gets an adapter of its own

## Context and Problem Statement

Some services can't be reached from a browser at
all — Google Cloud Speech-to-Text accepts only gRPC, and a model an organization runs
itself has no browser credentials — so how a deployment uses one decides
whether it can.

## Decision Drivers

- Something outside the browser has to receive the audio and pass it on: a
  server the organization runs in front of the service. The mock running in a page
  can't, since it's code in the same browser.
- The adapter streams to that server as it would to any service, so audio
  still never passes through the blueprint
  ([Decision 3](transcription-0003-audio-never-passes-through-the-blueprint.md)).
- A model an organization runs on its own servers, such as Whisper or NVIDIA
  Riva, is a real option for an organization that doesn't want conversation
  audio sent to a vendor, and has no browser path of its own.
- The session and the transcript see the same calls and events whatever the
  adapter streams to. How the adapter talks to the server in front of a
  service is inside the adapter's black box, as how it talks to Amazon is.

## Considered Options

- **(A)** Support only services a browser can reach. Google Cloud and
  self-hosted models are out.
- **(B)** A relay contract the blueprint defines, in AsyncAPI, which every
  such server implements, so one adapter works with any of them. The
  blueprint then defines what's inside an adapter's black box, with its own
  messages, subprotocol and signed tokens, none of which the session or the
  transcript ever sees.
- **(C) ✓** An adapter for that service, like any other, registered for its
  entry in the transcription-services registry. The organization runs a server in
  front of the service, and the adapter streams to it.

## Decision Outcome

Chosen option: C.

The session adapter is the one contract behind the session. A
service a browser can't reach is one more adapter: its credential service
answers `requestCredentials` with where the organization's server is and a credential
that server accepts, and the adapter speaks whatever that server
speaks. The blueprint defines no contract for that connection. An organization that
fronts several services with one server can reuse one adapter's code for all
of them, registered once for each.

## More Information

From [transcription](../transcription.md).
