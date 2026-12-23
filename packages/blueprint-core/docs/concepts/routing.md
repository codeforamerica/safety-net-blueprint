---
description: "Why each environment says where each domain, API and operation is answered."
---

# Routing

Routing says where each [domain](domains.md), API and operation is answered
in one [environment](build-and-release.md#7-release): by the mock server, by
a service at a URL, or by code you supply. The rules are in the
[routing pattern](../patterns/routing.md); this doc says why each one is
there.

## Configuration, not a contract

A contract says what an API is: its operations, its data, its events, its
behavior. Routing says where each operation is answered: by the mock server
running inside a web page, as the Explorer runs it
([running the contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page)),
by a service at a URL, or by code you supply. The same contracts run entirely
in a page for a demo, against your own servers in production, and against staging
in between, so where they run can't be part of them. An organization can
change contracts it takes from a package with an
[overlay](../guides/overlay-guide.md), but its server addresses, and which
vendor it uses, are its own.

Routing still gets what any configuration a person writes should: a published
schema, [`schemas/routing-schema.yaml`](../../base-contracts/schemas/routing-schema.yaml)
in blueprint-core, and validation against the contracts it routes. Every
domain, API, operation and `except` it names must exist; a `match` must name a
field of a request it routes, with a value that field allows; each entry has
one answer. `blueprint-validate --spec=DIR --routing=FILE` runs the checks,
and so do the mock server and the Explorer's build, with the same messages, so
a typo fails before anything runs rather than on a call.

## Who uses the format

The blueprint's own runtime reads it: the mock server, the Explorer, and an
app that runs the mock in its page. Your production services don't: they
route with the infrastructure you already have, such as an API gateway, a load
balancer or a service mesh, and the rules carry over. The same routes, for a
gateway:

- `domain: tickets`, `to: https://api.example.com/tickets`: send the tickets
  domain's paths to its service.
- `domain: '*'`, `except: [{ domain: tickets, api: comments }]`: send every
  domain to your services, except the comments API declared within tickets,
  which the mock server in the page answers.
- `operation: [startStream, …]`, `match: { provider: aws-transcribe }`,
  `to: https://…`, for one transcription service
  ([several implementations](#several-implementations-chosen-per-request)):
  a rule on the request body, or a small service in front
  that reads `provider` and forwards the request.

## Code that answers

`handler` is code that answers a route. In a file, it's the path of a
JavaScript module that exports a handler for each operation it answers, by
operationId; in code, a function, or such a module itself. A module needn't
answer every operation of the API it's routed for: an operation it doesn't
answer is answered as if the entry weren't there, such as by another entry
that sends it to your server. The mock server's command, `blueprint-mock`,
imports the module; `blueprint-release` and the Explorer's build bundle it,
with whatever it imports, since a page opened from disk can't import a
module.

A handler gets the request and `{ params, publish, call }`. `params` holds
the request's path parameters. `call` makes
another call by operationId, through routing, so it reaches whatever answers
that operation in this deployment. `publish` sends an event the contracts
declare, as a call to `publishEvent`, so it goes wherever routing sends
publishing ([where the event bus runs](inter-domain-communication.md#where-the-event-bus-runs)).
A [running adapter](adapters.md#a-running-adapter) reports with it.

## Several implementations, chosen per request

Some APIs have more than one implementation in a deployment, such as one
[adapter](adapters.md) per outside service, with a field of the request
deciding which answers. Each gets an entry with a `match`, written as a
[mock server stub](../../../blueprint-mock-server/docs/mock-server.md#event-stubs)'s match
is: dot paths into the request body, each with the value it must equal. The
first entry whose match the request meets answers it. In the
[transcription package](../../../transcription/README.md), which keeps
transcripts of conversations, a session has one adapter per speech-to-text
service, and `startStream` carries `provider`, so `match: { provider: whisper }`
picks Whisper's implementation.

A later request about the same resource may not carry the field: `stopStream`
names only the session. It goes to the entry that answered the earlier request
naming the same resource, by a path parameter with the name and value of a
field of that request, here `sessionId`. Without that, every deployment with
two vendors would have to write the same bookkeeping.

A match is equality only. If routing needs more, such as one of several
values, it would be a [CEL](https://cel.dev/) expression, the language the
blueprint's other conditions use, rather than a richer match.

## Single operations

Routing a whole domain or API keeps its data in one place. Routing one
operation of an API elsewhere splits it: a record the routed operation creates
is missing from the reads the rest of the API answers. So a single operation is
routed only when that can't happen: something outside the contracts answers it
anyway, as an adapter's operations are; several implementations answer it,
chosen by match; or it keeps no data of its own, as a credentials request or a
ruleset evaluation doesn't. Validation warns about a single operation routed
apart from the rest of its API.

## Prior art

- **Dapr components:** YAML files that choose which implementation backs a
  building block in each environment, without changing the application.
  Routing files do the same for an API.
- **WireMock:** stubs some requests and proxies the rest to a real service
  with `proxyBaseUrl`, the closest match to mocking part of a set of APIs and
  sending the rest to real services.
- **Google Cloud's `x-google-backend` and AWS API Gateway's
  `x-amazon-apigateway-integration`:** OpenAPI extensions that bind an
  operation to what answers it, such as a URL, a function or a mock. They're
  written into a deployment's own copy of the API document; routing keeps the
  binding in a file of its own, so the contracts stay the same in every
  deployment.
- **Mock Service Worker:** request handlers in the page, with `passthrough()`
  to send a request on to the real network, the shape of a routed handler
  beside the mock.
- **Content-Based Router** (*Enterprise Integration Patterns*): sends each
  message to a recipient chosen by the message's content, as a `match` does.
