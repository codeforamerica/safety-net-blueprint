---
description: "Say in each environment's configuration where each domain, API or operation is answered."
---

# Routing

## Summary

No contract says where it runs. Configuration for each [environment](../concepts/build-and-release.md#7-release) says which domain, API or operation is answered where, such as in the browser, by a service you run, or by a stand-in for testing, so the same contracts work in every arrangement.

## Use when

- Parts of a system run in different places, such as a session in the page and the record it keeps on a server.
- Services are built or bought one domain at a time, and the rest is answered by something else meanwhile, such as the mock server.
- A demo or a test answers an operation in place of the service that would, such as an adapter that holds a vendor's secret.

## Don't use when

- The contracts themselves have to differ for one contract set.
  - `use_instead`: An [overlay](overlay-customization.md).
- The other side is a service outside your system, with its own API.
  - `use_instead`: An [adapter](adapter.md) that implements a contract; routing then says where that adapter is.

## Rules

- Keep where things run out of the contracts: no hosts, and nothing saying "runs in the browser". A contract says what an API is; routing, configuration for each environment, says where it's answered.
- For the blueprint's own runtime, meaning the mock server, the Explorer and an app running the mock in its page, write routing as a routing file following [`routing-schema.yaml`](../../base-contracts/schemas/routing-schema.yaml), kept in the environment's folder as `environments/NAME/routing.yaml`. Check it with `blueprint-validate --spec=DIR --routing=FILE`, where `DIR` is a build or a release; the mock server and the Explorer's build run the same checks. Production services route with the infrastructure they already have, such as an API gateway, a load balancer or a service mesh, following these same rules; don't adopt the file for that.
- When code answers a route, write `handler:` with the path of a JavaScript module that exports a handler for each operation it answers, named by `operationId`. A handler gets the request and `{ params, publish, call }`: `publish` sends an event the contracts declare, through `publishEvent`; `call` makes another call by `operationId`, through routing.
- Route a domain with `domain:`, an API declared within a domain with `domain:` and `api:`, and operations with `operation:`. Use `except:` on an entry for what stays where it would otherwise be answered, such as one API of a domain routed to a server.
- When several implementations answer the same API, such as one session adapter per transcription service, route that API's operations by name, with one `operation:` entry per implementation, each with a `match`: dot paths into the request body, each with the value it must equal, written as a mock server stub's match is. The first entry whose match the request meets answers it, and a later request about the same resource that names none of the fields goes to the same entry. Match on a field the contract declares, with a value it allows.
- Call another domain's operation by `operationId`, so routing follows the call when that domain runs elsewhere; a call by method and path stays where the caller is.
- Route a whole domain or API where you can, with exceptions for what runs elsewhere. Route a single operation only when something outside the contracts answers it (an adapter's), when several implementations answer it chosen by match, or when it keeps no data of its own (a credentials request, a ruleset evaluation). Never route a single operation that reads or writes a resource whose other operations run elsewhere: a record created in one place is missing from the other's reads. `blueprint-validate` warns about one routed apart from the rest of its API.
- Route a domain's events with it: the events its state machines react to are delivered to wherever it runs.
- Publish and subscribe in contracts; leave where the event bus runs to routing. Publishing is the platform's `publishEvent` operation, routed like any other: to an event bus in the page when everything that follows the event runs there, or to the deployment's event log when something on a server does. A contract never names an event bus in the page.
- Pass on only the headers that describe a request, and a caller's credentials only where the entry's `includeHeaders` names them, such as `includeHeaders: [Authorization]`. A page holds no secrets, so what a page reaches must accept the user's own credential or none.

## Example

A deployment of the transcription package runs the transcription domain on a server, except the sessions API, which stays in the page; the session's actions call the transcript by `operationId`, so those calls reach the server. The session adapter's streaming operations are answered in the page by a handler module for one transcription service, and its credentials operation goes to the server, which holds the service's secret:

```yaml
routing:
  - domain: transcription
    to: https://api.example.com/transcription
    except:
      - domain: transcription
        api: sessions
  - operation: [startStream, pauseStream, stopStream]
    match: { provider: whisper }
    handler: ./adapters/whisper.js
  - operation: requestCredentials
    to: https://api.example.com/transcription
```

What the adapter publishes goes to the server's event log, where the transcript follows it. A demo with no backend routes only the adapter's operations, to a handler module in the page or to stubs; the session, its adapter and the transcript all run in the page, and the events never leave it.

## Rationale

[Routing](../concepts/routing.md)
