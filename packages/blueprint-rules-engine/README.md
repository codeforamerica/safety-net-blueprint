# @codeforamerica/blueprint-rules-engine

> Browser-compatible rules evaluator for Blueprint dependency graph rulesets

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-rules-engine.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-rules-engine)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-rules-engine.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

> **Reference implementation.** One way to do this, not the only one: use it as is, adapt it, or replace it. The contracts are the authority; anything that satisfies them works the same.

## Installation

```bash
npm install @codeforamerica/blueprint-rules-engine
```

## What it does

Evaluates a **compiled rule graph** — declarative [CEL](https://cel.dev/) expressions that
derive facts from inputs, such as a shipping quote from an order's weight, subtotal and
destination. It runs in Node.js and in a browser, with no network call. See
[Rules Contracts](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/rules-contracts.md)
for what a ruleset is.

Compiling a `*-rules.yaml` contract into a graph is a build step, and it belongs to
[`blueprint-core`](https://www.npmjs.com/package/@codeforamerica/blueprint-core). This
package is the runtime. Keeping the two apart is what lets the evaluator ship to a
browser: it imports only the CEL interpreter `@bufbuild/cel`, `@bufbuild/protobuf` for
CEL's value types, and core's CEL functions (`@codeforamerica/blueprint-core/cel`), which
load none of core's file or build code.

## Which to use

A ruleset defined in a blueprint contract set is reachable through its API:
every ruleset has a POST endpoint at the path it declares, under its domain's
address, which the mock server serves and a real implementation provides. An application should call
that endpoint — through the typed client `blueprint-generate-ts-clients` emits,
or any HTTP client — so the same call works against the mock, in a page or in
Node, and against a real service.

This package is for evaluating a ruleset without the blueprint's APIs: offline
or in the browser with no server, in tooling, or in tests of a ruleset itself.
It takes a compiled graph, the rules engine's own contract, which needs nothing
else from the blueprint. To run a ruleset from the command line, use
`blueprint-evaluate` from `@codeforamerica/blueprint-cli`.

## Usage

```js
import { evaluate } from '@codeforamerica/blueprint-rules-engine';

const nodes = evaluate(graph, { order: { subtotal: 30, weightKg: 2, destinationCountry: 'US' } });
nodes['quote.shipping'];   // { type: 'output', state: 'complete', value: 3 }
```

[Rules Engine](docs/rules-engine.md#usage) covers producing the graph, partial inputs, TypeScript, the browser bundle and decimal precision.

### Lists

A ruleset can compute a fact once for each item of a list, such as each parcel of an order, then decide about the whole list. A fact on the items comes back with one value per item, in the list's order, and its `missing` names each unresolved item by its position, such as `$.order.parcels[1].weightKg`. See [Facts on each item of a list](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/rules-guide.md#facts-on-each-item-of-a-list) in the Rules Guide.

## Related packages

- [`@codeforamerica/blueprint-core`](https://www.npmjs.com/package/@codeforamerica/blueprint-core) — compiles rulesets into graphs and resolves contracts
- [`@codeforamerica/blueprint-cli`](https://www.npmjs.com/package/@codeforamerica/blueprint-cli) — `blueprint-evaluate` runs rulesets from the command line; `blueprint-generate-ts-clients` emits typed per-ruleset clients
- [`@codeforamerica/blueprint-mock-server`](https://www.npmjs.com/package/@codeforamerica/blueprint-mock-server) — serves every ruleset's POST endpoint, at the path it declares

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/CHANGELOG.md) for release history.

## Documentation

The [docs](docs/) folder has [Rules Engine](docs/rules-engine.md), on how to use the engine, what any engine must reproduce and the engine's design decisions, and the [conformance report](docs/conformance.md). The framework's guides are in [blueprint-core's docs](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-core/docs), and the rules contracts themselves in [Rules Contracts](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/rules-contracts.md).

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
