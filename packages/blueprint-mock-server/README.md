# @codeforamerica/blueprint-mock-server

> A stand-in server that creates, reads, updates and deletes records, and runs actions, as Blueprint contracts say

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-mock-server.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-mock-server)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-mock-server.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

> **Reference implementation.** One way to do this, not the only one: use it as is, adapt it, or replace it. The contracts are the authority; anything that satisfies them works the same. The mock is for development and demos, not production.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-mock-server
```

## What It Does

A mock API server that reads a release of your contracts — built OpenAPI specs, state machines and the rest — and creates, reads, updates and deletes records, and runs actions, as the contracts say, with no backend. It runs on `node:http`, or as a `fetch` handler with no server at all, including in a browser, so user interfaces and tests can be built before the real services exist.

- **Generated endpoints** — every route the `*-openapi.yaml` files declare, generated at startup
- **Collections** — a collection per resource, with full CRUD, held in SQLite or in memory
- **Seeding** — loads sample records from `*-mock-data.yaml` files
- **State machine enforcement** — checks each action against the record's current state, its guards and who may take it
- **Rules and compositions** — serves every ruleset's and composition's endpoint, at the path it declares
- **SLA tracking** — starts, pauses and stops each record's SLA clocks as it changes state
- **Event streaming** — the platform's event log, and a Server-Sent Events stream of every event as it's sent
- **Event and HTTP stubbing** — simulate other services' answers for testing event-driven flows
- **Document upload** — only for the `document-management` operations of `@codeforamerica/blueprint-safety-net-contracts` (`uploadDocument`, `uploadDocumentVersion`, `getDocumentVersionContent`); records each file's name, type, size and hash, never the bytes. See [Document upload](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/docs/mock-server.md#what-gets-served)
- **Metrics endpoints** — computes and serves metrics from the records it holds
- **Search, filtering and pagination** on every list endpoint, and sorting on those that declare it
- **Routing** — hands domains, APIs or operations to a real service, or to code, while the rest stays mocked

## Quick start

Start it on a release, the folder `blueprint-release` writes for one environment:

```bash
npx blueprint-mock --spec=./release/local
```

It listens on port 1080. `--spec` also takes a single `contracts.json`, the
file `blueprint-bundle-contracts` writes: it reads exactly the documents the
file was built from, rather than whatever is on disk now, and it's the same
file a browser starts from.
[Getting Started: Building a New Domain](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/getting-started/new-domain-builders.md)
goes from an empty folder to a domain running on the mock.
`npx blueprint-mock --help` lists the options.

## Use it from code

| Import | What it has |
|---|---|
| `@codeforamerica/blueprint-mock-server` | `startMockServer`, `stopServer` and `isServerRunning`: the HTTP server, Node only |
| `@codeforamerica/blueprint-mock-server/server` | `createMockServer`, a mock that answers through `fetch`, in Node or a page; in Node also `startMockServer` and `stopServer`; and `runScenario` for running scenarios |
| `@codeforamerica/blueprint-mock-server/browser` | What `/server` has in a page, in Node too: `createMockServer` and the scenario functions, without the HTTP server |
| `@codeforamerica/blueprint-mock-server/client` | `createMockClient`, which runs some APIs in the page and sends the rest to a server |
| `@codeforamerica/blueprint-mock-server/store` | `createMemoryStore`, the in-memory store |
| `@codeforamerica/blueprint-mock-server/test-utils` | Helpers for tests against a running server |
| `@codeforamerica/blueprint-mock-server/routes` | Functions for the route table: the table of endpoints, keyed by method and path, that every request is matched against |
| `@codeforamerica/blueprint-mock-server/dist/blueprint-mock-server.esm-browser.js` | `createMockServer` and `createMockClient` in one file, for a page with no bundler |

In Node, from a `contracts.json` written by `blueprint-bundle-contracts`:

```js
import { readFile } from 'node:fs/promises';
import { createMockServer } from '@codeforamerica/blueprint-mock-server/server';

const contracts = JSON.parse(await readFile('./contracts.json', 'utf8'));
const mock = await createMockServer({ contracts });

const response = await mock.fetch(new Request('http://localhost/tickets/tickets'));
```

In a page, fetch `contracts.json` instead, and a path such as `/tickets/tickets` is enough.

## Environment Variables

The host, port, store and seed-data check can be set with environment variables; see [Configuration](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/docs/mock-server.md#configuration).

## Documentation

The [Mock Server guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/docs/mock-server.md) covers seed data, callers, events and stubs, routing to real services, scenarios, stores, and running the mock from code.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/CHANGELOG.md) for release history.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
