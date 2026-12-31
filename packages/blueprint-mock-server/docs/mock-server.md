---
description: "Run the contracts as a working server for development and testing, with no hand-written endpoints."
---

# Mock Server

The mock server answers requests as a
[contract set](../../blueprint-core/docs/guides/contract-sets.md) says: the
REST APIs its OpenAPI specs describe, and the behavior its state machines,
rules and metrics describe. Every endpoint is generated from the contracts
when it starts; there's no hand-written endpoint code. It's for development,
testing and demos, not for real users.

## Quick start

The mock runs a release: a build with the addresses for one environment
filled in, which `blueprint-release` writes (see
[Release](../../blueprint-core/docs/concepts/build-and-release.md#7-release)).
In a project set up as in
[Building a New Domain](../../blueprint-core/docs/getting-started/new-domain-builders.md):

```bash
npx blueprint-mock --spec=./release/local
```

```bash
curl http://localhost:1080/health
# → { "status": "ok", "domains": ["platform", "tickets"] }
```

Stop it with Ctrl-C. If something else already holds the port, the mock stops
that process with `npx kill-port`, which npm downloads on first use, and
tries again.

## What gets served

Each API is served at its address's path in the release: with
`TICKETS_URL=http://localhost:1080/tickets` in the environment's `.env`, the
tickets API's `/tickets` is at `http://localhost:1080/tickets/tickets`. How
the build gives each API its address, and the release fills it in, is in
[Build and Release](../../blueprint-core/docs/concepts/build-and-release.md).

**REST endpoints** — generated from each OpenAPI spec (`*-openapi.yaml`): list, get, create, update, delete. Each resource's records are kept in a collection, the mock's store for that resource (see [Stores](#stores)). Requests are validated against schemas — an update's body against its update schema, and the record it leaves against the resource's schema — and errors return the shared error shape. Changing a field marked `readOnly` gets `422`, whatever the caller's roles: only the server's own calls, a state machine acting as the system, may set one. An id field that names another record declares it with `x-relationship` ([References between records](../../blueprint-core/docs/conventions/resources.md#references-between-records)); in a create or update, such an id must name a record the mock holds, in any domain, or the write is refused with a `422` naming the field. Ids of records outside the contracts (`resource: External`), ids whose resource depends on a type field (`resource: Polymorphic`), and ids into a collection forwarded to a real service aren't checked.

**Action (RPC) endpoints** — generated from state machine files (`*-state-machine.yaml`): one `POST` per action, such as `POST /tickets/tickets/{ticketId}/resolve`. The server enforces valid state transitions (409 on invalid), evaluates guards, runs the action's steps, tracks SLA clocks (deadlines a record must meet, declared as [SLA types](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#sla-types)), and sends events.

**Metrics endpoints** — `GET /platform/metrics` lists every metric the metrics files (`*-metrics.yaml`) declare, each with the domain that declares it, and `GET /platform/metrics/{domain}/{metricId}` gets one. Values are computed from the records the mock holds when requested. One metric's `q` filters the records it counts and `groupBy` groups them, both only by the fields the metric lists in `dimensions`; any other field is refused with 400: `GET /platform/metrics/tickets/open_tickets?q=priority:high&groupBy=assigneeId`.

**Registry endpoints** — a registry is a list of entries the contracts declare, such as policies or services ([Registry entry](../../blueprint-core/docs/administer/configuring.md#add-a-registry)). `GET /platform/registry` lists the registries the contracts declare, by the domain that owns each and its type, and `GET /platform/registry/{domain}/{type}` and `/platform/registry/{domain}/{type}/{entryId}` read their entries, straight from the `*-registry-{type}.yaml` files. Files of one domain's type combine; an entry id two of them define is a validation error (`duplicate-registry-entry`), and stops the mock from starting.

**Rules endpoints** — one `POST` per ruleset, at `/{domain}` and the path the ruleset declares. See the [rules guide](../../blueprint-core/docs/guides/rules-guide.md#endpoints).

**Document upload** — handled for three operations only, by their operationIds, written for the `document-management` domain of `@codeforamerica/blueprint-safety-net-contracts`: `uploadDocument` and `uploadDocumentVersion` take a `multipart/form-data` body with a `file` part and store the record in that domain's `documents` and `document-versions` collections, and `getDocumentVersionContent` reads it back. The mock keeps each file's name, type, size and SHA-256 hash, never its bytes, so `getDocumentVersionContent` answers with JSON describing the file rather than the file. Another operation with a file in its body isn't handled this way.

Each route has one source. A transition, [composition](../../blueprint-core/docs/concepts/resource-composition.md) (one response that brings records together) or ruleset is served from the contract that produced it; the operation the build generated for it in an OpenAPI document only documents it. Two documents declaring the same route stop the mock from starting, with an error naming both — and `blueprint-validate` reports any route two contracts claim before that, including two in the same file.

To add an operation or resource, change the contract, then build, release and restart the mock.

## Seed data

At startup, the server fills its collections from two sources:

- **Mock data** — `*-mock-data.yaml` files. They're contracts like any other, so the build and release carry them, and the server loads the release's own; `--seed=DIR` also loads those found under `DIR`. Each declares its domain with a top-level `domain`; every other key is a record, named for the schema it's an example of, then `Example` and a number: `TicketExample1` is a `Ticket`, and goes in the collection whose list response holds tickets. When two schema names fit a key, the longer one wins: `TicketCommentExample1` is a `TicketComment`. A record is an object with an `id`, and may hold an `items` list of its own; an example shaped as a list response — `items` with `total`, `limit` and `offset` — or with no `id` is left out, with a warning naming it. `blueprint-mock` checks every record against its schema, as seeding stores it, and doesn't start if one doesn't fit, naming it: `$now` tokens are filled in first, and `createdAt` and `updatedAt` aren't required, since seeding sets them. With no mock data, collections start empty.
- **Config files** (`*-config.yaml`) — catalog entries that the server treats as system-managed records. See [Config-managed resources](../../blueprint-core/docs/conventions/resources.md#config-managed-resources).

```yaml
# contracts/tickets-mock-data.yaml
domain: tickets

TicketExample1:
  id: 11111111-1111-4111-8111-111111111111
  name: Printer jam
  description: The second-floor printer jams on every job.
  status: open
```

Build and release again, and the next start loads it.

**`POST /mock/reset`** empties every collection and clears all stubs, then restores the config-managed catalog entries. It doesn't load the mock data again: you get empty collections plus the catalog. Use it at the start of each test suite to start from a clean, known state.

**`POST /mock/reseed`** empties every collection and loads the mock data startup loaded again, read from disk, so edits made since startup show. It leaves stubs as they are.

```bash
curl -X POST http://localhost:1080/mock/reset
```

### Time tokens in seed files

Seed files support `$now` tokens so that fixtures stay current regardless of when the server starts. A token is resolved in any string field, at any depth, when the mock data is loaded: at startup, and again at `POST /mock/reseed`.

| Token | Resolves to |
|-------|-------------|
| `$now` | The time the mock data is loaded, T |
| `$now-P30D` | T − 30 days |
| `$now+P7D` | T + 7 days |
| `$now+PT8H` | T + 8 hours |
| `$now+P1M` | T + 1 calendar month |
| `$now+P2D@09:30` | T + 2 days, local time pinned to 09:30 |
| `$now@17:00` | Today, local time pinned to 17:00 |

The offset is `+` or `-` and an ISO 8601 duration, in whole numbers. `M` is months before the `T` and minutes after it: `$now+P1M` is a month away, `$now+PT30M` half an hour — so `$now+P30M` is 30 months. When the day doesn't exist in the month it lands in, it's the last day of that month: January 31 + `P1M` is February 28 (29 in a leap year). The `@HH:MM` pin sets the time of day in local server time.

All tokens in a single seed load resolve against the same instant, so relative timestamps within a fixture are internally consistent.

`createdAt` and `updatedAt` are the exception: seeding sets both to a fixed time, the same on every run, with each record of a collection a minute earlier than the one before it, so a list, newest first, comes out in the order the mock data gives. Whatever mock data gives for them, tokens included, is replaced.

A malformed token (e.g. `$now+7days`) fails the check, so `blueprint-mock` doesn't start, naming the record, rather than writing the raw string to the database. A mock started in a page doesn't run the check; it leaves that record out, with a warning.

```yaml
TicketExample2:
  id: 22222222-2222-4222-8222-222222222222
  name: Projector won't turn on
  dueAt: "$now+P1D@09:30"
  status: open
```

You can also use `$now` tokens in event stub `response.data` fields — there, the time is calculated when the stub fires, not when the server started.

## Caller context

The mock identifies the caller the way the contract set's security scheme says (the framework's `components/security-schemes.yaml`, see [API security declarations](../../blueprint-core/docs/concepts/identity-access.md#api-security-declarations)). With a token scheme (a bearer JWT, OAuth 2.0 or OpenID Connect), it reads the caller from the token's claims that the scheme's `x-caller` names, `sub` and `roles` by default. It checks the token's signature only when run as a server with an OpenID Connect scheme (below); otherwise, and always in a page, it reads the claims without checking. With the framework's default, or when a request has no token, it reads two headers:

| Header | Description |
|--------|-------------|
| `X-Caller-Id` | ID of the acting user (used in `$caller.id` expressions, e.g., to assign a ticket to the agent who takes it) |
| `X-Caller-Roles` | Comma-separated roles (e.g., `support-agent,supervisor`). Operations with actor restrictions return 403 if none of the caller's roles match. |

An action needs to know who is asking: without a token, a request to an action endpoint must send `X-Caller-Id`, or it's refused with `400`.

```bash
curl -X POST http://localhost:1080/tickets/tickets/TICKET_ID/resolve \
  -H "X-Caller-Id: agent-1" \
  -H "X-Caller-Roles: support-agent"
```

A guard, written in [CEL](https://cel.dev/) (Common Expression Language), reads the caller as `caller.id` and `caller.roles`, and any other field the scheme's `x-caller` names, such as `caller.teams`. A step's values read the same fields as `$caller.id`, `$caller.roles` and `$caller.teams`.

An event published with `POST /platform/events` gets `authid` and `authtype` from the caller (CloudEvents' authcontext extension), whatever the event says; with nobody identified, `authtype` is `unauthenticated`.

Run as a server (`blueprint-mock`), when the scheme is OpenID Connect, the mock checks a token a request sends against the identity provider's published keys, found through its discovery document: the signature, the issuer and the expiry. A bad token gets `401` with `WWW-Authenticate: Bearer error="invalid_token"`. A request with no token is still identified by the headers above. The mock in a page never checks tokens.

**Response codes from action endpoints:**
- `400` — the request doesn't say who the caller is (no `X-Caller-Id` and no token)
- `403` — the caller's roles don't satisfy the operation's actor requirements
- `404` — no record has the id in the path
- `409` — the resource is in the wrong state for this transition, or a guard condition failed
- `422` — the request body failed schema validation

## When an action's call fails

An action, or a reaction to an event, and the calls it makes to its own domain's records are one transaction. When any call fails, the mock puts back every record of the domain they changed and sends none of their events; the action answers with the call's error, and a failed reaction is logged. A call to another domain is done once it succeeds, as it would be in another service. The [behavioral contract DSL](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md) says how a contract handles a failure with `catch`.

## Domain events

### Watching the event stream

Subscribe to live events as they fire:

```bash
curl -N http://localhost:1080/platform/events/stream
```

Each message is a Server-Sent Events frame with the full CloudEvents 1.0 envelope as JSON.

### Firing events

`POST /platform/events` sends an event, as a full CloudEvents 1.0 envelope. It goes in the platform's event log and on the stream, and a state machine that reacts to its type runs, as it would for an event a domain sent:

```bash
curl -X POST http://localhost:1080/platform/events \
  -H "Content-Type: application/json" \
  -d '{
    "specversion": "1.0",
    "type": "tickets.ticket.resolved",
    "source": "/tickets",
    "subject": "TICKET_ID",
    "data": {}
  }'
```

To answer an event that hasn't been sent yet, register an [event stub](#event-stubs).

## Event stubs

An event stub registers a reply to a later event: when an event of the type it names is sent, the mock also sends the stub's response event, built from the one that triggered it. Use one to stand in for another service's answer to an event, such as a survey service that sends a satisfaction survey when a ticket is resolved.

Each stub answers one event and is then removed. When an event is sent, the first stub registered whose `on` and `match` fit it answers. Either way the event is sent; a matching stub also sends its response.

```bash
curl -X POST http://localhost:1080/mock/stubs/events \
  -H "Content-Type: application/json" \
  -d '{
    "on": "tickets.ticket.resolved",
    "response": {
      "type": "surveys.survey.sent",
      "data": { "channel": "email" }
    }
  }'
```

- `on` — the CloudEvents type to match, exactly as the contracts name it (`tickets.ticket.resolved`)
- `match` — optional dot-path field matchers against the event envelope; all must match
- `response.type` — the type of the event to send in reply
- `response.data` — merged with the trigger event's data; give only what's different

The reply's data is, in order: an id named for the trigger's resource (e.g., `ticketId`), set to the trigger's `subject`; the trigger event's data; then `response.data`, which wins where they overlap. The reply's `causationid` is set to the trigger event's `id`, so a scenario can fetch the response for a specific trigger with `GET /platform/events?causationid=TRIGGER_EVENT_ID`.

**Stub IDs** are human-readable, from the last two segments of `on`: `ticket.resolved-1`, `ticket.resolved-2`, etc.

### Timer stubs

A state machine asks for a [timer](../../blueprint-core/docs/concepts/timers.md), a later event such as a deadline, by sending `platform.timer.requested`. On the mock, timers don't fire on their own: a timer stub fires one. The request already names the event to send when the timer fires and its data, so a timer stub needs no `response`.

A timer stub fires one timer and is used up. Registering it fires the oldest matching timer that's already waiting — asked for, not fired, not cancelled — at once; with none waiting, it fires the next one asked for.

Name the timer you mean by its `timerId`, `{domain}.{timerType}.{objectId}`: take the action that requests the timer, then register a stub for it. Say the tickets machine asks for a `first_response_deadline` timer, two business days out (`fireAfter: P2D`, `calendarType: business`), when a ticket is created, and escalates the ticket when it fires, as in [Timers](../../blueprint-core/docs/concepts/timers.md#declaring-timers-in-state-machines):

```bash
# Create a ticket — creating it asks for its first_response_deadline timer
curl -X POST http://localhost:1080/tickets/tickets \
  -H "Content-Type: application/json" \
  -d '{"name": "Printer jam"}'

# Fire that ticket's timer — it's waiting, so the stub fires it now
curl -X POST http://localhost:1080/mock/stubs/events \
  -H "Content-Type: application/json" \
  -d '{
    "on": "platform.timer.requested",
    "match": { "data.timerId": "tickets.first_response_deadline.TICKET_ID" }
  }'

# The ticket should now be escalated
curl http://localhost:1080/tickets/tickets/TICKET_ID | jq .status
# → "escalated"
```

Match only `data.callback.event`, the event the timer sends, when nothing else of that kind can be waiting. Where one mock runs several flows, as a test suite or a set of scenarios does, an earlier flow's timer may still be waiting, and the stub fires that one instead. Omit `match` to fire any timer.

### Managing event stubs

```bash
curl http://localhost:1080/mock/stubs/events                               # list all
curl -X DELETE http://localhost:1080/mock/stubs/events/ticket.resolved-1   # remove one
curl -X DELETE http://localhost:1080/mock/stubs/events                     # clear all
```

## HTTP stubs

An HTTP stub answers a request to any mock server path in place of the mock: nothing is read or stored, and no state machine runs. Each stub answers one request and is then removed, the first registered first: register one per call you expect, then check it was used.

Use HTTP stubs to stand in for an outside service that a state machine calls through an [adapter](../../blueprint-core/docs/concepts/adapters.md), such as an address check: say the tickets machine reacts to `tickets.ticket.created` by calling the address-check adapter's `checkAddress`, at `POST /address-check-adapter/check-address`.

```bash
# Register a stub
curl -X POST http://localhost:1080/mock/stubs/http \
  -H "Content-Type: application/json" \
  -d '{
    "match": {
      "method": "POST",
      "domain": "address-check-adapter",
      "url": "/check-address"
    },
    "response": {
      "status": 200,
      "body": { "valid": true }
    }
  }'
# → 201 { "id": "http.check-address-1", "type": "http", ... }
```

**`match` fields:**

| Field | Required | Description |
|-------|----------|-------------|
| `url` | yes | Request path. With `domain`, this is relative to the domain (e.g., `/check-address`). Without `domain`, it is the full request path. |
| `domain` | no | The path prefix the API is served under (e.g., `address-check-adapter`). When set, the effective match path is `/DOMAIN` followed by `url`. Use this to scope a stub to one API when several share the same endpoint path. |
| `method` | no | HTTP method (e.g., `POST`). Omit to match any method. |

**`response` fields** (optional — defaults to 200 `{}`):

| Field | Default | Description |
|-------|---------|-------------|
| `status` | 200 | HTTP status code |
| `body` | `{}` | JSON response body |

**DELETE stubs** default to `status: 204` with no body.

Both kinds of stub are checked against [`schemas/stubs-schema.json`](../schemas/stubs-schema.json) when registered. A key the schema does not name is rejected with a `422` naming it, rather than being kept and silently ignored.

**Verifying consumption:** after the flow that triggers the adapter call, `GET /mock/stubs/http` should return an empty list.

```bash
# 1. Register the stub before triggering the flow
curl -X POST http://localhost:1080/mock/stubs/http \
  -H "Content-Type: application/json" \
  -d '{"match": {"method": "POST", "domain": "address-check-adapter", "url": "/check-address"}}'

# 2. Trigger the flow: creating a ticket sends tickets.ticket.created,
#    and the reaction calls POST /address-check-adapter/check-address
curl -X POST http://localhost:1080/tickets/tickets \
  -H "Content-Type: application/json" \
  -d '{"name": "Printer jam"}'

# 3. Verify the stub was consumed
curl http://localhost:1080/mock/stubs/http
# → { "items": [], "total": 0 }
```

### Managing HTTP stubs

```bash
curl http://localhost:1080/mock/stubs/http                                  # list all
curl -X DELETE http://localhost:1080/mock/stubs/http/http.check-address-1   # remove one
curl -X DELETE http://localhost:1080/mock/stubs/http                        # clear all
```

## Routing to a real service

Routing hands a domain, an API declared within one, or operations to something other than the mock — a real service at a URL, or code — while everything else stays mocked. Routing is configuration, not part of the contracts; why, and how the same rules carry over to a gateway in front of the real system, is in [routing](../../blueprint-core/docs/concepts/routing.md). It is how a team connects real services one domain at a time without leaving the mock environment, and how a page with no backend answers an operation itself.

```yaml
# environments/staging/routing.yaml — per environment; keep it out of the contracts directory
routing:
  - domain: tickets
    to: https://tickets.example.com
    includeHeaders: [Authorization]
  - operation: checkAddress
    to: http://localhost:4000
    timeoutMs: 5000
  - domain: orders
    except: [{ domain: orders, api: payments }]
    to: https://orders.example.com
```

An environment's routing belongs in its folder, beside its `.env`, and `blueprint-release` carries it into the release's `config/routing.yaml`, with each module a handler names bundled in `config/adapters/` (see [Release](../../blueprint-core/docs/concepts/build-and-release.md#7-release)). Started on that release, and only that one, the mock uses it; with more than one `--spec`, it reads no release's routing:

```bash
npx blueprint-mock --spec=./release/staging
```

`--routing` gives a file in its place:

```bash
npx blueprint-mock --spec=./release/local --routing=routing.yaml
```

In a page, pass the same entries to `createMockServer({ contracts, routing })`, or to `createMockClient`, which keeps a page's own APIs and sends the rest to the server with a `*` entry ([A client and a server](#a-client-and-a-server)). Both are checked against [`schemas/routing-schema.yaml`](../../blueprint-core/base-contracts/schemas/routing-schema.yaml) in blueprint-core, and against the contracts, by core's `validateRouting`.

| Field | |
|---|---|
| `domain` | Every route the domain's API declares, state machine actions included, and every event its state machines receive, including any API declared within it. Named as its documents declare it, in `info.x-domain` (or a top-level `domain`), or `*` for every domain, which also answers any request the mock has no route for. |
| `api` | An API declared within the `domain` beside it, by the name its documents give it in `info.x-api` — `payments` — with its routes and received events. A domain's documents are its API, so its own API is routed by naming the domain, and a part of it with no API of its own, such as an adapter, by naming its operations. |
| `operation` | An operation by its id, or a list of them; an id is unique in the contract set: an OpenAPI `operationId`, or an AsyncAPI `receive` operation's, which the build names for the receiving API and the event (`notificationsReceivesTicketsTicketResolved`). |
| `match` | Only the requests whose JSON body has these values: dot paths into the body, each with the value it must equal, as a [stub's match](#http-stubs) is written. For several implementations of the same operations: [Several implementations](#several-implementations). Only on an `operation` entry. |
| `except` | What stays in the mock, inside the entry: `{ domain, api }` or `{ operation }` on a domain, `{ domain }` too on `*`, `{ operation }` on an API. Not on an operation entry. |
| `to` | The service's base URL. For a request, its path is a prefix: `https://host/api` serves `/tickets/tickets` at `https://host/api/tickets/tickets`. It may not carry a username or password. |
| `handler` | Code that answers instead. In a file, the path of a JavaScript module, relative to the file, that exports a handler for each operation it answers, by operationId. In code, a function, `(request, context) => response` — `fetch`'s signature, as an [MSW](https://mswjs.io/) resolver has — answering every operation the entry covers, or such a module itself. [Handlers](#handlers). |
| `includeHeaders` | Headers to pass along beyond the defaults, below. |
| `timeoutMs` | How long to wait before answering `504`. Defaults to 10000. |

Each entry names a domain, an API by its `domain` and `api`, or operations, and one of `to` or `handler`. When entries overlap, the narrowest answers: an operation over an API, an API over a domain, a domain over `*`, whichever is listed first. The server refuses to start when an entry names nothing the contracts declare, names the same thing twice, names an operation more than one document declares, names a `send` operation — an API sends its own events — has an `except` outside it, matches a field no request it routes has or a value the field doesn't allow, or carries a key the schema does not. `npx blueprint-validate --spec=RELEASE --routing=FILE` runs the same checks without starting anything.

**Prefer a domain to an operation.** A routed operation answers from the real service's data while the rest of its domain answers from the mock's, so a record the real service creates is invisible to the mocked reads beside it. Routing the whole domain keeps them together. The server warns about operations routed apart from the rest of their API, unless something outside the contracts answers it anyway, as an adapter's operations are.

### Handlers

A handler gets the request and a context: `params`, the request's path parameters; `call(operationId, { params, query, body })`, which makes another call, through routing, and answers `{ status, body }`, with the `method`, `path` and body `sent`; and `publish(event, data, { subject })`, which sends an event the contracts declare, named by its type or the end of it — `payment.authorized` — through `publishEvent`, so it goes wherever routing sends publishing. Both send the `Authorization`, `X-Caller-Id` and `X-Caller-Roles` headers of the request the handler is answering, so they're made as the same caller, as an adapter running in that caller's browser would make them; a header the handler passes itself takes precedence. A module can leave operations out: one it doesn't export is answered as if it weren't routed. A module that answers none of what its entry routes stops the server.

```yaml
routing:
  - operation: [authorizePayment, capturePayment, refundPayment, requestPaymentToken]
    handler: ./adapters/card-payments.js
```

```js
// adapters/card-payments.js
export async function authorizePayment(request, { publish, call }) {
  const payment = await request.json();
  const { body: token } = await call('requestPaymentToken', { body: { /* … */ } });
  // … ask the payment processor, then report:
  await publish('payment.authorized', { orderId: payment.orderId }, { subject: payment.paymentId });
  return Response.json({ metadata: payment.metadata ?? {} }, { status: 202 });
}
```

### Several implementations

When more than one implementation answers the same operations — one payment adapter per payment processor — give each entry a `match`. The first whose match the request's body meets answers it:

```yaml
routing:
  - operation: [authorizePayment, capturePayment, refundPayment, requestPaymentToken]
    match: { processor: card }
    handler: ./adapters/card-payments.js
  - operation: [authorizePayment, capturePayment, refundPayment, requestPaymentToken]
    match: { processor: bank-transfer }
    handler: ./adapters/bank-transfers.js
```

`authorizePayment` carries `processor`, from the order, so it picks the entry. `capturePayment` and `refundPayment` carry no `processor`: they go to the entry that answered the earlier request naming the same payment, by a path parameter with the name and value of one of that request's fields. A request no entry matches is answered `501`.

### Answering in a page

A page with no backend — a live demo running in the browser — answers an operation with a `handler`. A payment adapter calls the token service's `requestPaymentToken`, which whoever runs the system provides to issue a short-lived credential for the payment processor. A demo that gets one from its own sign-in provider instead answers that operation in the page, echoing the request's `metadata` as every adapter does:

```js
const mock = await createMockServer({
  contracts,
  routing: [{
    operation: 'requestPaymentToken',
    handler: async (request) => {
      const { metadata, ...asked } = await request.json();
      return Response.json({ metadata, ...await tokenFromSignIn(asked) });
    },
  }],
});
```

A test answers it with an [HTTP stub](#http-stubs) on the operation's path instead.

A handler can also forward the call to a real service, adding what only the page has, such as the visitor's sign-in token. Send only the headers the service reads, not the request's own: a header the page adds, such as the Explorer's `X-Caller-Id`, fails every call with "Failed to fetch" unless the service's CORS allows it. A route with `to` passes on only an allowlist of headers for the same reason. Read the body before sending it on: passed along as the request's own stream, Chrome sends it only to a server that speaks HTTP/2, and any other refuses the call.

```js
handler: async (request) => {
  const url = new URL(request.url);
  // Only what the service reads, not every header the page sent.
  const headers = {
    'Content-Type': request.headers.get('Content-Type') ?? 'application/json',
    Authorization: `Bearer ${await idTokenFromSignIn()}`,
  };
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text();
  return fetch(`https://adapter.example.com${url.pathname}${url.search}`, { method: request.method, headers, body });
},
```

The Explorer's portal takes each environment's routing from its release, the same file, or from a script of the site's own: see [Routing](../../blueprint-explorer/docs/guides/explorer-portal.md#routing) in the Explorer's portal guide.

What a handler answers is checked against the operation's response schema. One the schema doesn't allow is answered `502`, naming what is wrong, and logged, so a broken handler shows at once.

### Events a routed domain receives

Routing a domain or API also covers the events its state machines react to — its `receive` operations, in the events AsyncAPI the build generates. The mock doesn't run those reactions; it delivers the event to whoever answers instead, so a real notifications service hears that the mock's tickets domain resolved a ticket. The delivery is the [CloudEvents HTTP binding](https://github.com/cloudevents/spec/blob/main/cloudevents/bindings/http-protocol-binding.md)'s structured mode:

```http
POST https://notifications.example.com
Content-Type: application/cloudevents+json
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01

{ "specversion": "1.0", "type": "tickets.ticket.resolved", "source": "/tickets", "subject": "…", … }
```

It goes to `to` as written — CloudEvents defines no path, so it is the URL a webhook would be — or to a `handler` as that same request. An event is delivered once to each routed `receive` operation, however many of the API's machines react to it. A delivery that fails is logged and dropped; the mock has no queue to retry from.

### Events a routed domain sends

The other way round: when a state machine the mock keeps reacts to an event a routed API sends — a payments API in a page reacting to orders placed on the server — the mock reads that service's events and handles each as `POST /platform/events` would. It reads them the ways the platform contract offers, through the same `to` or `handler`:

- `GET /platform/events/stream`, filtered to the events it needs, reconnecting with `Last-Event-ID` after a drop so nothing is missed;
- `GET /platform/events`, polled every few seconds, when the service has no stream and answers `404`, `405` or `501`.

It starts on its own when the mock is built, one reader per service, and logs `EVENTS TYPES from SERVICE`. An event the mock already has — one it sent there itself — is skipped, and one that arrives isn't delivered back. In a page, `mock.stopFollowing()` stops reading.

Each mock keeps its own events, reactions and stubs, so a page can build one for itself and another standing in for the server, and route the first to the second's `fetch` with a `handler`.

### Headers

Only headers that describe the request are passed on by default: `Accept`, `Accept-Language`, `Content-Type`, `If-Match`, `If-None-Match`, `Idempotency-Key`, `traceparent` and `tracestate`. Everything else, credentials included, is dropped unless `includeHeaders` names it — so a service that needs the caller's token gets it only with `includeHeaders: [Authorization]`.

The same list governs what comes back: the real service's `Set-Cookie` reaches the caller only if `includeHeaders` names it. The service's own CORS headers never do.

The mock attaches no credential of its own. Where the target needs one, it is either the caller's — a user's bearer token, named in `includeHeaders` — or the target holds it, as an adapter in front of a vendor system does.

### What comes back

The real service's status, headers and body, unchanged except as above. A target that cannot be reached answers `502`, one that is too slow `504`, and a redirect is refused with a `502` naming where it pointed — the mock sends requests only to the targets the configuration names.

An [HTTP stub](#http-stubs) still outranks a routed route: registered on one, it answers in the service's place, once, and the next request is routed.

### In a browser

A page holds no secrets, so a route to a service from a page can reach only one that accepts a user's own credential, or none:

- **CORS.** The target must allow the page's origin. A third-party service usually does not.
- **No shared credentials.** A credential the system itself holds for an outside service cannot be in a page. Route to an adapter that holds it — run locally by the person using the page, or hosted — or answer with a `handler` that gets a short-lived credential for the person, as the [payment token example](#answering-in-a-page) does.

### What routing does not reach

- **Calls a state machine makes by path.** A call by `operationId` goes through the route table, so it is routed; a call written as a method and path is carried out inside the mock and is not. A machine uses one only for its own domain's records, which are routed with its reactions; `blueprint-validate` warns about one into another domain.
- **The real service's events nothing here reacts to.** The mock reads only the events its own machines need ([above](#events-a-routed-domain-sends)). A service can publish others to it at `POST /platform/events`.

## Scenarios

A [scenario](../../blueprint-core/docs/concepts/scenarios.md) is a sequence of calls toward a goal, written as an [Arazzo](https://spec.openapis.org/arazzo/) document — the OpenAPI Initiative's format for API workflows. The same file runs as a test, is walked a step at a time on the Explorer's Scenarios page, and runs against a real implementation with any Arazzo runner, such as Redocly's Respect. How to write and organize one is in the [contract file conventions](../../blueprint-core/docs/conventions/contract-files.md#scenarios).

The mock's own runner, `runScenario` from `@codeforamerica/blueprint-mock-server/server`, runs the subset of Arazzo below and refuses anything else by name, so a scenario never passes on a step the runner skipped:

- steps by `operationId`, with `parameters` (path, query, header) and `requestBody.payload`, sent as JSON, or for an upload as `multipart/form-data`, where a part the operation declares as a file is given as `{ fileName, contentType, content }`
- reusable parameters, `{ reference: $components.parameters.NAME }`
- runtime expressions — `$statusCode`, `$response.body#/POINTER`, `$response.header.NAME`, `$steps.ID.outputs.NAME`, `$inputs.NAME` — whole, or embedded in a string as `{$…}`
- selectors (Arazzo 1.1), `{ context, selector, type }`, in outputs, parameter values and request bodies. A JSONPath made only of names and indexes (`$.items[0].id`) gives that value, and fails the step when it isn't there; one with a filter or a wildcard (`$.items[?@.status == 'open'].id`) gives a list, which may be empty. To use one item of such a list later, select `/0` from it with a JSON Pointer
- `successCriteria` comparisons joined by `&&`, and `jsonpath` conditions, which pass when they match anything; and `outputs`
- workflows that depend on earlier ones, `dependsOn`, reading what they produced as `$workflows.ID.outputs.NAME`, on the same mock throughout
- `onFailure` actions of type `retry`, with `retryAfter` in seconds and `retryLimit`, for a step checking what the mock does after it answers, such as a state machine's reaction to an event
- steps that run another workflow, `workflowId`, passing its inputs as parameters with no `in` and reading what it produced as `$outputs.NAME`. A workflow in another Arazzo document is named `$sourceDescriptions.NAME.WORKFLOW_ID`, where `NAME` is a source of type `arazzo`; give the runner that document in `documents`. The runner finds it by the source's `url`: a relative one resolved from the scenario's own path, or a contract package file's URL
- a choice of workflows to run, `workflows: [WORKFLOW_ID, …]`, each with every workflow it depends on, in the document's order. By default the runner runs every workflow no step runs
- more than one source, with each step's operation qualified as `$sourceDescriptions.NAME.OPERATION_ID`, as Arazzo requires. An API in a contract package the set uses is a source by its URL, so one scenario can test a system built from several packages
- steps that send or receive a message (Arazzo 1.1), naming an AsyncAPI operation with `action: send` or `receive`. Receiving waits for the event on the mock's event stream, read as `$message.payload#/POINTER`; sending publishes one, with the step's `header` parameters, such as `X-Caller-Id`, as the request's headers. A receive step takes the first message of its kind, not taken by an earlier step, that meets its `successCriteria`, so it can pick its own record's event out of several by `subject`. It waits up to its `timeout`, in milliseconds, or 2 seconds when it gives none. A step on a document with `servers` of its own, reached over a connection rather than the event bus, is refused

A failed step stops its workflow, since later steps would act on what it did not produce. `runScenario` runs a scenario through, or `until` a given step (`{ workflowId, stepId }`); `startScenario` runs it a step at a time on the same server, as the Scenarios page does.

Both take these options:

- `fetch` — the function requests are sent through, such as `mock.fetch`
- `operations` — each operation's method and path, by operationId, from `operationIndex`
- `inputs` — optional, each workflow's inputs, by workflowId
- `origin` — optional, the origin request URLs are built on; `http://localhost` by default
- `onStep` — optional, called with each step's result as it finishes
- `documents` — optional, the other Arazzo documents whose workflows a step may run
- `workflows` — optional, the workflows to run, by workflowId

A scenario can call the mock's own routes too — registering a stub that stands in for a scheduler, say. Name `https://contracts.codeforamerica.org/mock/mock-openapi.yaml` as a source and call its operations by the operationIds in [`contracts/mock-openapi.yaml`](../contracts/mock-openapi.yaml); `controlOperations(mock)` gives them to the runner. Such a scenario runs against the mock only.

```js
import { createMockServer, runScenario, operationIndex, controlOperations } from '@codeforamerica/blueprint-mock-server/server';
import { extract } from '@codeforamerica/blueprint-core/browser';

const mock = await createMockServer({ contracts });
const docs = extract(contracts, 'docs');
const arazzo = docs.filter((doc) => doc.type === 'arazzo');
const scenario = arazzo[0];
const operations = new Map([...operationIndex(docs), ...controlOperations(mock)]);
// documents: the other Arazzo documents, whose workflows a step may run.
const [workflow] = await runScenario(scenario, { fetch: mock.fetch, operations, documents: arazzo });
workflow.passed; // and workflow.steps: each request, response and check
```

## The mock's own endpoints

The routes the mock serves itself — `/health`, the stub endpoints, `/mock/reset` and `/mock/reseed` — are described in [`contracts/mock-openapi.yaml`](../contracts/mock-openapi.yaml), whose request bodies reference the stub schema. A scenario calls them through it, as [Scenarios](#scenarios) describes.

It is for scenarios and for reading, not for the mock: passed to `blueprint-mock` as a contract, it declares routes the mock already serves, and the server refuses to start.

## Record shape on create

When the mock stores a newly created resource, it applies the following defaults to fields not present in the request body:

| Field type | Default behavior |
|---|---|
| Required + nullable (`type: [X, "null"]`) | Initialized to `null` |
| Required + array (`type: "array"`) | Initialized to `[]` |
| Optional (not in `required`) | **Omitted** — not present in the stored record |

The same rule applies wherever a state machine's value expression fills something in: a call's body, an event's data, an action's response or a `set:`. An expression that finds nothing leaves its field out, and a `null` is left out where the schema it goes into doesn't accept one. The rule is in the conventions' [Null and absent](../../blueprint-core/docs/conventions/resources.md#null-and-absent).

## Sorting (`?sort=`)

The mock sorts list endpoints as the [sorting conventions](../../blueprint-core/docs/conventions/http.md#sorting) say, by the fields their `x-sortable` declares:

```bash
curl "http://localhost:1080/tickets/tickets?sort=-priority,createdAt"
```

- Endpoints without `x-sortable` reject any `?sort=` with `400 INVALID_SORT_FIELD` — the parameter is not silently ignored.
- A `?sort=` may name at most `maxFields` fields, 5 when `x-sortable` doesn't say, as the conventions say.
- Null values sort last on ascending order, first on descending.

## Stores

Resources are held in a store, chosen at startup.

```bash
npx blueprint-mock --spec=./release/local                  # sqlite (default)
npx blueprint-mock --spec=./release/local --store=memory   # in memory
```

**`sqlite`** keeps one `.db` file per collection, in the package's own `generated/mock-data/` folder (in `node_modules/@codeforamerica/blueprint-mock-server/`), in a folder for its domain (`tickets/tickets.db`), so it can be inspected with the `sqlite3` CLI.

**`memory`** holds everything in Maps. It's faster, leaves nothing on disk, and loads no native module, which is also a way past a `better-sqlite3` build failure. Nothing survives the process.

In practice the two are hard to tell apart, because the server clears and reseeds every collection at startup either way: SQLite's durability is never relied upon.

### Using a store directly

```js
import { createMemoryStore } from '@codeforamerica/blueprint-mock-server/store';

const store = createMemoryStore();
store.insertResource('tickets/tickets', { id: 'ticket-001', status: 'open' });
store.findAll('tickets/tickets', { status: 'open' });
```

The server keeps each collection under its domain and its path, parameters left out: `/tickets` in the tickets domain is `tickets/tickets`, and `/tickets/{ticketId}/comments` is `tickets/tickets/comments`.

`./store` exports the in-memory store on its own, without a native module, so it can be used in a browser or in a test that has no need of a server. The SQLite store isn't exported; `blueprint-mock` uses it.

Every method is synchronous, as both implementations are.

### Writing another store

`src/stores/contract.js` documents the store's methods and three behaviors that are easy to get wrong, because they come from SQLite's storage model rather than from the method names: reads return copies rather than references, ordering is `createdAt` descending rather than insertion order, and a `null` filter matches a missing field as well as an explicit null.

The [store conformance test](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/tests/unit/store-conformance.test.js), which isn't part of the published package, runs every case against both implementations; a new store is correct when it passes. In a clone of the repository, add your store to it and run `node --test packages/blueprint-mock-server/tests/unit/store-conformance.test.js`.

## Running the mock from code

### In Node

```js
import { startMockServer, stopServer } from '@codeforamerica/blueprint-mock-server/server';

await startMockServer(['./release/local']);
// ... run tests ...
await stopServer(false);
```

`startMockServer(specs, seedDir, store, routing)` starts the HTTP server, as `blueprint-mock` does:

- `specs` — a list of what `--spec` takes
- `seedDir` — optional, a folder of mock data, as `--seed` takes
- `store` — optional, `'sqlite'` or `'memory'`
- `routing` — optional, a list of [routing](#routing-to-a-real-service) entries. Unlike `blueprint-mock`, `startMockServer` doesn't read a release's `config/routing.yaml`, so pass its entries here. A `handler` must be a function or an imported module; a path to a module, as a routing file names one, isn't imported.

It resolves to `{ routes }`, the live [route table](#options), once the server is listening. When the server can't start, it prints the error and exits the process with code 1, as `blueprint-mock` does, rather than throwing.

`stopServer()` exits the process when it has stopped; pass `false` to keep the process running. `isServerRunning(host, port)` resolves to `true` when something answers HTTP at that address, `localhost` and `MOCK_SERVER_PORT` (1080) by default.

What each entry point exports:

| Import | Exports |
|---|---|
| `@codeforamerica/blueprint-mock-server` | `startMockServer`, `stopServer` and `isServerRunning`: the HTTP server, Node only |
| `/server` | In Node, everything `/browser` has plus `startMockServer`, `stopServer` and `isServerRunning`. In a page, only what `/browser` has; the package's export conditions keep the Node server out of a browser bundle |
| `/browser` | `createMockServer`, from a contracts artifact through `fetch`, and `runScenario`, `startScenario`, `operationIndex` and `controlOperations` for [scenarios](#scenarios). The same in Node and in a page |
| `/client` | `createMockClient`; see [A client and a server](#a-client-and-a-server) |
| `/store` | The in-memory store; see [Using a store directly](#using-a-store-directly) |
| `/routes` | The functions that build and match the route table; see [Options](#options) |
| `/test-utils` | Helpers for tests against a running server; see [Tests against a running server](#tests-against-a-running-server) |

### In a page

The route table has no dependency on `node:http`, so the same handlers answer in a page. Hand `createMockServer` a contracts artifact, the file `blueprint-bundle-contracts` writes, and it returns a `fetch`:

```js
import { createMockServer } from '@codeforamerica/blueprint-mock-server/server';

const contracts = await (await fetch('./contracts.json')).json();
const mock = await createMockServer({ contracts });

const response = await mock.fetch(new Request('/tickets/tickets'));
```

`mock.fetch` has `fetch`'s own signature, so it can be called directly, handed to a test runner, or assigned over `window.fetch`.

A request is answered as soon as its own change is made; the reactions to the events it sent, such as a state machine reacting to a ticket being created, run afterwards. `await mock.whenIdle()` settles once they're all done, so a test checks what they did at that moment, or that something didn't happen, rather than after a guessed wait.

`/client` and `/server` are the source, for a page that has a bundler. For one that doesn't, use `dist/blueprint-mock-server.esm-browser.js`: one ES module with every dependency inside and nothing else to install, exporting both `createMockClient` and `createMockServer`. Copy it next to the page and import it from there, or import it by that path from the package (`@codeforamerica/blueprint-mock-server/dist/blueprint-mock-server.esm-browser.js`). The licenses and notices of the third-party code inside it are at the end of the file; keep them with it.

The Explorer's Scenarios page, which `blueprint-portal` adds to a portal, is a worked example.

### A client and a server

Some APIs run in the page rather than on the server, like a payment API whose adapter holds a credential only for the person using that tab. `createMockClient` runs those in the page and sends everything else to the server. It takes the same options as `createMockServer`; a routing entry for every domain (`domain: '*'`) names the server, and its `except` names what the page keeps. It starts with no seeded records, since what it keeps is the page's own.

```js
import { createMockClient } from '@codeforamerica/blueprint-mock-server/client';

const client = await createMockClient({
  contracts,
  routing: [{
    domain: '*',
    to: 'https://api.example.com',
    except: [{ domain: 'orders', api: 'payments' }],
    includeHeaders: ['Authorization'],
  }],
});
```

`to` can be a `handler` instead, such as a mock server's `fetch`, to run both in one page. A request for something the client's contracts don't have goes to the server too, so a client bundled with only its own domains (`blueprint-bundle-contracts --domain=…`) still reaches everything else.

### With a generated client

Assigning over `window.fetch` only reaches code that calls `fetch`. An SDK generated with `blueprint-generate-ts-clients --http-client=fetch` takes the mock's `fetch` directly: `createClient({ baseUrl, fetch: mock.fetch })`. The default, `@hey-api/client-axios`, uses `XMLHttpRequest` in a browser, so that swap leaves every generated call going to the network. Hand the mock to axios instead:

```js
import { createClient } from './clients/tickets/client';
import { listTickets } from './clients/tickets';

const client = createClient({
  baseURL: '/tickets',
  adapter: 'fetch',
  env: { fetch: mock.fetch },
});

await listTickets({ client });
```

Both settings have to be there when the client is built: `createClient` hands its config to `axios.create`, and setting them on an instance afterwards leaves the default adapter in place.

### Options

| Option | Default | |
|---|---|---|
| `contracts` | — | Parsed output of `blueprint-bundle-contracts` |
| `store` | a fresh in-memory store | Any store implementation |
| `basePath` | `''` | A path prefix to strip before matching |
| `baseUrl` | `''` | Base for `Location` headers |
| `seed` | `true`; `false` for `createMockClient` | Seed from the artifact's mock-data documents |
| `routing` | `[]` | Domains, APIs and operations a real service or a `handler` answers — see [Routing](#routing-to-a-real-service) |

`basePath` matters when the page is not at the root of its origin. GitHub Pages serves a project site from `/REPO/`, so a request for `/tickets/tickets` from a page under `/REPO/mock/` arrives as `/REPO/mock/tickets/tickets`:

```js
createMockServer({ contracts, basePath: location.pathname.replace(/\/[^/]*$/, '') });
```

The prefix is stripped once, before matching, so handlers and HTTP stubs never see it.

Every endpoint is a function from a `Request` to a `Response`, held in a table keyed by method and path, `routes` in what `createMockServer` returns; `@codeforamerica/blueprint-mock-server/routes` exports the functions that build and match it. See [the route table](decisions/mock-server-0001-the-route-table-matches-paths-itself.md).

### Tests against a running server

`@codeforamerica/blueprint-mock-server/test-utils` has helpers for tests that call a mock running on port 1080; `BASE_URL` is fixed at `http://localhost:1080`. `fetch` is a small fetch-like helper: it takes a full URL and `{ method, headers, body }`, with `headers` a plain object and `body` an object, sent as JSON, and answers with `ok`, `status`, `headers`, `json()` and `text()`. `caller(id, roles)` gives the caller headers, `injectEvent(type, data, subject)` posts an event, and `registerHttpStub`, `clearStubs` and `clearHttpStubs` manage stubs.

To start and stop the server around a suite:

- `setupServer(contractsDir, seedDir)` uses the mock already on port 1080, or starts one on `contractsDir`, a release or a `contracts.json` file, with `seedDir` as `--seed`. Either way it then calls `POST /mock/reset`. It resolves to whether it started the server.
- `teardownServer(started)` stops the server when `started`, what `setupServer` resolved to, is true, and leaves one that was already running.
- `resetServer()` calls `POST /mock/reset`.
- `createTestRunner()` gives a small runner for a script of checks: `test(label, fn)` runs one and prints ✓ or ✗ without stopping the script, `section(title)` prints a heading, and `results()` gives `{ passed, failed }`.
- `loadAllSpecs({ specsDir })` resolves to the server's view of every OpenAPI document in a folder: each API with its endpoints and the path it's served under, so a test can find where a collection is before requesting it.

```js
import { fetch, caller, injectEvent, clearStubs, BASE_URL } from '@codeforamerica/blueprint-mock-server/test-utils';

const res = await fetch(`${BASE_URL}/tickets/tickets`, { headers: caller('agent-1', ['support-agent']) });
await injectEvent('tickets.ticket.resolved', {}, 'TICKET_ID');
await clearStubs();
```

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `MOCK_SERVER_HOST` | `localhost` | Server bind address |
| `MOCK_SERVER_PORT` | `1080` | Server port |
| `MOCK_STORE` | `sqlite` | `sqlite` or `memory` — takes precedence over `--store` |
| `SKIP_VALIDATION` | unset | `true` skips checking the seed data against its schemas when the mock starts |

```bash
MOCK_SERVER_HOST=0.0.0.0 MOCK_SERVER_PORT=8080 npx blueprint-mock --spec=./release/local
```

## Commands

| Command | Description |
|---------|-------------|
| `npx blueprint-mock --spec=./release/local` | Start the server on a release, loading its mock data |
| `npx blueprint-mock --spec=contracts.json` | Start from a bundled contracts artifact instead of walking a directory |
| `npx blueprint-mock --stop` | Stop whatever is listening on the mock's port, with `npx kill-port` (downloaded on first use) |
| `npx blueprint-mock --help` | List the options |

Options for starting the server:

| Option | Description |
|---------|-------------|
| `--spec=PATH` | A release or a `contracts.json` file (required). Repeatable: the mock serves every one given together. A release's `config/routing.yaml` is read only when one `--spec` is given |
| `--seed=DIR` | Also load the `*-mock-data.yaml` files under `DIR` |
| `--store=memory` | Hold resources in memory instead of SQLite — nothing written to disk, no native module |
| `--routing=FILE` | Route domains, APIs or operations to a real service — see [Routing](#routing-to-a-real-service) |
| `--detach` | Start in the background, logging to `mock-server.log` in the release's folder, or beside `contracts.json` |
| `--log=PATH` | With `--detach`, the log file, or a folder to put `mock-server.log` in |

| Endpoint | Description |
|---------|-------------|
| `POST /mock/reset` | Clear runtime data and stubs; restore config-managed resources |
| `POST /mock/reseed` | Empty every collection and load the mock data startup loaded again |
| `POST /mock/stubs/events` | Register an event stub |
| `GET /mock/stubs/events` | List active event stubs |
| `DELETE /mock/stubs/events/{id}` | Remove a specific event stub |
| `DELETE /mock/stubs/events` | Clear all event stubs |
| `POST /mock/stubs/http` | Register an HTTP stub |
| `GET /mock/stubs/http` | List active HTTP stubs |
| `DELETE /mock/stubs/http/{id}` | Remove a specific HTTP stub |
| `DELETE /mock/stubs/http` | Clear all HTTP stubs |

## Troubleshooting

### Port already in use

```
Error: listen EADDRINUSE: address already in use :::1080
```

Starting the mock stops whatever holds its port, with `npx kill-port`, and tries again; this error means the second try failed too. Stop the other process yourself, or start the mock on another port:

```bash
npx blueprint-mock --stop                                   # stop whatever listens on the mock's port
MOCK_SERVER_PORT=8080 npx blueprint-mock --spec=./release/local
```

A mock started with `--detach` stops with `npx blueprint-mock --stop` too.

### `better-sqlite3` fails to build

```
gyp ERR! build error
```

The SQLite store uses `better-sqlite3`, a native module, which npm builds from source when there's no prebuilt copy for your platform and Node version. Install build tools, then install again:

- **macOS:** `xcode-select --install`
- **Ubuntu/Debian:** `sudo apt-get install build-essential python3`
- **Windows:** install Python and the Visual Studio Build Tools, with the "Desktop development with C++" workload. See [node-gyp's instructions for Windows](https://github.com/nodejs/node-gyp#on-windows).

Or start the mock with `--store=memory`, which loads no native module.

### Database corruption

```
Error: SQLITE_CORRUPT: database disk image is malformed
```

Start the server with `--store=memory`, which keeps nothing on disk.

### Search returns nothing

Search returns no results when it should. Check:

- the field name
- case: an exact match (`field:value`) compares case as written; other text matches ignore it
- that the seed records have a value for the field

See [Search syntax](../../blueprint-core/docs/conventions/resources.md#search-syntax).

### Stale or wrong data

The API returns records left over from earlier requests. Clear the records, then load the seed records again:

```bash
curl -X POST http://localhost:1080/mock/reset
curl -X POST http://localhost:1080/mock/reseed
```

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [The route table matches paths itself](decisions/mock-server-0001-the-route-table-matches-paths-itself.md) | Endpoints are `fetch`-shaped functions in a table keyed by method and OpenAPI path, so one can be swapped for a real one with no adapter; the mock's own matcher works in a browser and accepts a trailing slash. |
| 2 | [References are resolved where they are read](decisions/mock-server-0002-references-are-resolved-where-they-are-read.md) | The mock keeps `$ref` references and follows each one where it's needed, so the contracts aren't multiplied in size and the same code runs in a browser. |
