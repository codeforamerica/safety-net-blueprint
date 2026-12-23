---
description: "Generate typed TypeScript clients and Zod schemas from a release, and call the APIs with them."
---

# API Clients

`blueprint-generate-ts-clients` writes TypeScript code for calling a contract
set's APIs: a typed function for each operation, a type for each schema, and
[Zod](https://zod.dev/) schemas that check data at runtime. The examples here
use the `tickets` domain from
[Getting Started: Building a New Domain](../../blueprint-core/docs/getting-started/new-domain-builders.md).

## Tooling

Client generation uses [`@hey-api/openapi-ts`](https://github.com/hey-api/openapi-ts) with these plugins:

- `@hey-api/typescript` — TypeScript types (compile-time only, no runtime cost)
- `@hey-api/zod` — Zod schemas for checking requests and responses at runtime
- `@hey-api/sdk` — a typed function for each operation, which checks what it sends and receives against the Zod schemas
- `@hey-api/client-axios`, or `@hey-api/client-fetch` with `--http-client=fetch` — what sends the requests

Static types and runtime checks are separate: a type-only import carries no Zod code, and the SDK functions check data without you calling Zod.

## Generating Clients

Generate from a [release](../../blueprint-core/docs/concepts/build-and-release.md#7-release), so each API's address is the environment's:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
```

Generating from a build works too, but a build leaves each address as a `${VAR}`, so set the address yourself, as in [Configure the client](#configure-the-client).

The SDK sends requests with [axios](https://axios-http.com/) by default; install `axios` and `zod` in the project that uses the clients. With `--http-client=fetch`, it uses `fetch` and needs only `zod`. Run `npx blueprint-generate-ts-clients --help` for every flag.

Generate again whenever the contracts change, and run the TypeScript compiler to find code that used a renamed or removed field.

## Package Structure

The output has a folder for each domain, an `index.ts` that exports each as a namespace, and a `tsconfig.json` for compiling the output on its own:

```typescript
import { tickets, platform } from './api';
```

Each domain module provides:

| Export | Description |
|--------|-------------|
| SDK functions | `listTickets`, `getTicket`, `createTicket`, `resolveTicket`, etc. |
| Types | `Ticket`, `TicketCreate`, `TicketList`, etc. |
| `Events` | The API's events, typed, when it sends any: [Typed events](#typed-events) |
| `Annotations` | The domain's annotations, when it has any: [Annotations](#annotations) |
| `Rules`, `{Ruleset}Inputs`, `{Ruleset}Result` | The domain's rulesets, when it has any: [Rulesets](#rulesets) |

The root export also provides search helpers:

| Export | Description |
|--------|-------------|
| `q()` | Combines search conditions into one query string |
| `search` | Methods like `eq()`, `contains()` and `gte()` that each write one condition |

### Import Paths

```typescript
// Root: each domain as a namespace, and the search helpers
import { tickets, q, search } from './api';

// One domain's functions and types
import { getTicket, listTickets, type Ticket } from './api/tickets';

// Client configuration
import { createClient, createConfig } from './api/tickets/client';

// Zod schemas
import { zTicket } from './api/tickets/zod.gen';
```

## Basic Usage

### Configure the client

Each domain has a default client, set to the address its release gave it. To use another address, create a client and pass it to each call:

```typescript
// src/api-client.ts
import { createClient, createConfig } from './api/tickets/client';

export const client = createClient(createConfig({
  baseURL: process.env.TICKETS_URL ?? 'http://localhost:1080/tickets',
}));
```

With `--http-client=fetch`, the option is `baseUrl`, and a `fetch` option takes a `fetch` function of your own.

### Calling the API

```typescript
import { getTicket, listTickets, resolveTicket } from './api/tickets';
import { client } from './api-client';

// List open tickets, ten at a time
const list = await listTickets({ client, query: { limit: 10, q: 'status:open' } });
if (list.data) console.log(list.data.items);

// Get one ticket
const one = await getTicket({ client, path: { ticketId } });
if (one.data) {
  console.log(one.data.name, one.data.status);
} else {
  console.error(one.error);
}

// Take an action. The mock server needs to know who's asking.
await resolveTicket({ client, path: { ticketId }, headers: { 'X-Caller-Id': 'someone' } });
```

A call returns `data` on success and `error` when the API answers with an error. Pass `throwOnError: true` to have it throw instead.

## Using Types

### Type-only imports

```typescript
import type { Ticket } from './api/tickets';

function describeTicket(ticket: Ticket) {
  return `${ticket.name} — ${ticket.status}`;
}
```

### Zod schemas

```typescript
import { zTicket } from './api/tickets/zod.gen';

const result = zTicket.safeParse(unknownData);
if (result.success) {
  console.log('Valid ticket:', result.data);
} else {
  console.error(result.error.issues);
}

// Throws when the data doesn't match
const ticket = zTicket.parse(apiResponse);
```

A Zod schema drops fields it doesn't name, even where the contract allows more: see [Known Limitations](known-limitations.md).

## Typed events

An API that sends events has `Events` beside its SDK functions, generated from the events document the build writes beside it (`*-events-asyncapi.yaml`): a type for each event with its exact `data`, `Events.is` to narrow an event by its type, and `Events.publish` to send one through the platform's `publishEvent`, when the contract set has the platform's events API.

Check an event's type, and its `data` is typed:

```typescript
import { tickets } from './api';

if (tickets.Events.is(event, 'tickets.ticket.resolved')) {
  console.log(event.subject, event.data);   // data is the resolved event's shape
}
```

Publish one, as an [adapter](../../blueprint-core/docs/concepts/adapters.md) does, with its data checked against the event's schema:

```typescript
await tickets.Events.publish('tickets.ticket.resolved', ticket, { subject: ticket.id });
```

The subject is the record the event is about, and the partition key, which keeps one subject's events in order, defaults to it. Data missing a required field, or a type the API doesn't send, doesn't compile. Extra fields in `data` are allowed, so a newer publisher can add some without breaking an older reader.

## Rulesets

A domain with a [rules contract](../../blueprint-core/docs/concepts/rules-contracts.md) gets, for each ruleset:

- **The endpoint function**, such as `quoteShipping`, which calls the ruleset's POST endpoint like any other operation.
- **`{Ruleset}Inputs` and `{Ruleset}Result`**, such as `ShippingQuoteInputs` and `ShippingQuoteResult`: the ruleset's inputs, and its outputs by name.
- **`Rules`**, with an `evaluate` for each ruleset that runs its compiled graph in the page or in Node, with no request, through [`@codeforamerica/blueprint-rules-engine`](../../blueprint-rules-engine/README.md), which the project then needs installed.

With the `shippingQuote` ruleset of the [Rules Guide](../../blueprint-core/docs/guides/rules-guide.md), in an `orders` domain:

```typescript
import { orders } from './api';
import { quoteShipping, type ShippingQuoteInputs } from './api/orders';

const inputs: ShippingQuoteInputs = { order: { subtotal: 30, weightKg: 2, destinationCountry: 'US' } };

// Through the API
const response = await quoteShipping({ body: inputs, headers: { 'X-Caller-Id': 'someone' } });
if (response.data) console.log(response.data['quote.shipping'].value);   // 3

// In the page, with no request
const result = orders.Rules.shippingQuote.evaluate(inputs);
console.log(result['quote.shipping'].state);   // 'complete'
```

## Search Query Syntax

List endpoints take a `q` parameter of conditions in `field:value` form. Every form it takes is in [Search syntax](../../blueprint-core/docs/conventions/resources.md#search-syntax).

### Search helpers

The root export has `q()` and `search` for building a query:

| Method | Description | Example Output |
|--------|-------------|----------------|
| `search.eq(field, value)` | Exact match | `status:open` |
| `search.contains(field, value)` | Contains (case-insensitive) | `name:*printer*` |
| `search.gt(field, value)` | Greater than | `priority:>2` |
| `search.gte(field, value)` | Greater than or equal | `priority:>=2` |
| `search.lt(field, value)` | Less than | `createdAt:<2026-01-01` |
| `search.lte(field, value)` | Less than or equal | `createdAt:<=2026-01-01` |
| `search.exists(field)` | Field has a value | `assigneeId:*` |
| `search.notExists(field)` | Field has no value | `-assigneeId:*` |
| `search.in(field, values)` | Any of the values | `status:open,resolved` |
| `search.not(field, value)` | Not this value | `-status:resolved` |

`q()` joins conditions with spaces, and every condition must match:

```typescript
import { q, search } from './api';
import { listTickets } from './api/tickets';
import { client } from './api-client';

const query = q(
  search.eq('status', 'open'),
  search.contains('name', 'printer'),
  search.notExists('assigneeId')
);
// "status:open name:*printer* -assigneeId:*"

const response = await listTickets({ client, query: { q: query, limit: 25 } });
```

A query string written by hand works the same: `'status:open name:*printer*'`.

## With React Query

```typescript
// src/hooks/useTickets.ts
import { useQuery } from '@tanstack/react-query';
import { getTicket, listTickets } from '../api/tickets';
import { client } from '../api-client';

export function useTickets(query?: { limit?: number; offset?: number; q?: string }) {
  return useQuery({
    queryKey: ['tickets', query],
    queryFn: async () => {
      const response = await listTickets({ client, query });
      if (response.data) return response.data;
      throw new Error('Failed to fetch tickets');
    },
  });
}

export function useTicket(ticketId: string) {
  return useQuery({
    queryKey: ['tickets', ticketId],
    queryFn: async () => {
      const response = await getTicket({ client, path: { ticketId } });
      if (response.data) return response.data;
      throw new Error('Failed to fetch ticket');
    },
    enabled: !!ticketId,
  });
}
```

Usage in a component:

```typescript
// src/components/TicketList.tsx
import { useTickets } from '../hooks/useTickets';

export function TicketList() {
  const { data, isLoading, error } = useTickets({ limit: 25, q: 'status:open' });

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Error: {error.message}</div>;

  return (
    <ul>
      {data?.items.map((ticket) => (
        <li key={ticket.id}>
          {ticket.name} — {ticket.status}
        </li>
      ))}
    </ul>
  );
}
```

## With Redux Toolkit

```typescript
// src/store/slices/ticketSlice.ts
import { createAsyncThunk } from '@reduxjs/toolkit';
import { getTicket } from '../../api/tickets';
import { client } from '../../api-client';

export const fetchTicket = createAsyncThunk(
  'tickets/fetchById',
  async (ticketId: string, { rejectWithValue }) => {
    const response = await getTicket({ client, path: { ticketId } });
    if (response.data) return response.data;
    return rejectWithValue('Failed to fetch ticket');
  }
);
```

## Fields added by overlays

The clients are generated from the contracts as built, with the set's [overlays](../../blueprint-core/docs/guides/overlay-guide.md) applied, so a field an overlay adds, or a value it allows, is in the types and Zod schemas like any other.

## Annotations

A domain's [annotations](../../blueprint-core/docs/concepts/contract-metadata.md), the information attached to its fields, actions and events in `*-annotations*.yaml` files, are on its namespace as `Annotations`:

```typescript
import { tickets } from './api';

// What's attached to one field
tickets.Annotations.schema['ticket.description'];
// → { dataClassification: ['pii'] }

// Every field classified as personal information
const piiFields = Object.entries(tickets.Annotations.schema)
  .filter(([, annotation]) => annotation.dataClassification?.includes('pii'))
  .map(([path]) => path);
```

`Annotations` has a section for each part of an annotations file: `schema` (keyed by field path), `operations` (keyed by action or operation), `state-machine` (keyed by state), `registry` (keyed by registry entry), `events` (keyed by event type) and `facts` (keyed by ruleset fact).

A domain without annotation files has no `Annotations` export.

## Troubleshooting

**Type errors after generating again:**
- A field was renamed or removed in the contracts
- Run the TypeScript compiler to find each use

**Runtime validation errors:**
- The SDK checks each response against its Zod schema
- The API returned data that doesn't match the contract: a missing required field or a wrong type
