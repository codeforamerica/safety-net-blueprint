---
description: "Endpoints are fetch-shaped functions in a table keyed by method and OpenAPI path, matched by the mock's own short matcher rather than a router dependency."
status: accepted
---

# The route table matches paths itself

## Context and Problem Statement

The mock serves every endpoint the contracts declare, in Node and in a
browser page. It needs a way to hold those endpoints and to find the one that
answers a request, and the choice decides how an endpoint is swapped for a
real one and what the mock depends on.

## Decision Drivers

- Every endpoint is a function from a `Request` to a `Response`, with the
  matched path parameters as a second argument: `fetch`'s signature, which a
  real `fetch` meets by ignoring the second argument. So making an endpoint
  real is assigning a different function, with no adapter, and anything that
  can make a `Request` can serve the table: a Node server, a service worker,
  or a direct call in a test.
- Paths are written as the contracts write them, in OpenAPI's `{param}` form,
  so the public surface doesn't carry a web framework's `:param` convention.
- Contract paths have only literal segments and single-segment parameters.
- The router must run in a browser as well as in Node.
- A trailing slash is accepted: `/tickets/{ticketId}/` reaches the same
  endpoint as `/tickets/{ticketId}`.
- `.` and `..` are path navigation, not ids, so they never match a path
  parameter; capturing `..` would hand a traversal-shaped string to the store.

## Considered Options

- **(A)** Express, a Node web framework. It doesn't run in a browser.
- **(B)** A Fetch-native router such as Hono or itty-router. Both run in a
  browser, but Hono's handlers take a context object, which puts an adapter
  back at the point where an endpoint is swapped for a real one. itty-router
  keeps `fetch`'s signature, but its paths use the `:param` form, so every
  OpenAPI path would be converted on the way in, and it adds a dependency for
  what literal and single-segment matching needs.
- **(C)** The W3C `URLPattern`, with `urlpattern-polyfill` where the runtime
  lacks it. It's strict about trailing slashes, so `/tickets/{ticketId}/`
  would answer `404`.
- **(D) ✓** The mock's own matcher, about forty lines, in
  `src/http/route-table.js` behind `matchPath`, over a `Map` keyed by method
  and `{param}` template.

## Decision Outcome

Chosen option: D.

### Consequences

- The table is a `Map` from `'METHOD /path'` to an entry with the operation's
  `operationId` and its handler, such as
  `'GET /tickets/tickets/{ticketId}' → { operationId, handler }`.
- The first registration for a key is kept, and the first route that matches
  a request answers it, in the order routes were registered, even where a
  later route has a literal segment in a parameter's place. Callers rely on
  that order: a composition's panel routes are registered before the
  generated routes for the same paths so the panels answer them, and the event
  stream before the item routes so `{id}` doesn't capture `/events/stream`.
- Two contract documents registering the same route stop the mock from
  starting, naming both; the same document registering a route again does
  nothing.
- If contract paths ever need wildcards, optional segments or patterns,
  `urlpattern-polyfill` behind the same `matchPath` interface is the
  replacement, with its trailing-slash handling dealt with.
- [`tests/unit/route-table.test.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/tests/unit/route-table.test.js) covers the matching rules.

## More Information

From [mock-server](../mock-server.md).
