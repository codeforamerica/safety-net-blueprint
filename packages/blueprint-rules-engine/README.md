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

The examples use the `shippingQuote` ruleset from the
[Rules Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/rules-guide.md):
shipping is free on a domestic order over 50, and otherwise costs 1.5 a kilogram.

```js
import { evaluate } from '@codeforamerica/blueprint-rules-engine';

const nodes = evaluate(graph, {
  order: { subtotal: 30, weightKg: 2, destinationCountry: 'US' },
});

nodes['quote.shipping'];
// { type: 'output', state: 'complete', value: 3 }
```

The return is a flat map of every fact in the graph, keyed by fact name. Inputs are keyed
by the graph's top-level namespaces — `{ order: … }` for paths beginning
`$.order`.

To produce the graph, compile the contract once at build time:

```js
import { discover, load, generate } from '@codeforamerica/blueprint-core';

const docs   = discover('./contracts', 'rules').map(load);
const graphs = generate(docs, 'graph');   // [{ graph, … }, …]
```

Compiled graphs are also written to disk as `*-graph.yaml` by `blueprint-build`, so a
consumer can load one directly rather than depending on core at all.

### Partial inputs

Inputs may be incomplete. Nothing throws — each fact reports what it could do:

| `state` | Meaning |
|---|---|
| `complete` | Resolved; every input it reads was supplied |
| `placeholder` | Resolved, but at least one input fell back to a default declared in the graph |
| `missing` | Could not compute; `missing` lists the input paths it could not reach |
| `error` | Could not compute; `message` says why (bad input type, failed expression, or a dependency in one of those states) |

Each node also carries `type`, either `output` (a fact the ruleset declares as an answer)
or `intermediate` (a step on the way to one).

Omit an input and the facts that need it say exactly what they need:

```js
evaluate(graph, { order: { subtotal: 30, destinationCountry: 'US' } });   // no weight

// quote.shipping → {
//   type: 'output', state: 'missing', value: null,
//   missing: ['$.order.weightKg']
// }
```

A fact needs only what its answer depends on. Over the free-shipping line, the weight
doesn't matter, so the quote is complete without it:

```js
evaluate(graph, { order: { subtotal: 80, destinationCountry: 'US' } });

// quote.shipping → { type: 'output', state: 'complete', value: 0 }
```

So a form can ask only for the inputs still needed, and nothing else.

The ruleset's rates are `constants`, fixed values the graph carries, so a result that
rests on them is complete. An input with a declared default is different: omit it and the
fact resolves as a `placeholder`, the default assumed. Defaults are read from the graph's
`inputs`, which declares them per field path, so supplying part of a namespace still
defaults the rest of it.

## TypeScript

Types ship with the package — no `@types` install.

```ts
import { evaluate, type Graph, type FactNode } from '@codeforamerica/blueprint-rules-engine';

const nodes: Record<string, FactNode<unknown>> = evaluate(graph, inputs);

const quote = nodes['quote.shipping'];
if (quote.state === 'missing') {
  quote.missing;   // string[] — narrowed by the discriminated union
}
```

`FactNode` is a union discriminated on `state`, so `missing` and `message` are reachable
only on the states that carry them.

For per-ruleset input and result types rather than `unknown`, generate a client with
`blueprint-generate-ts-clients`: it emits `${Ruleset}Inputs` and `${Ruleset}Result` and a
`Rules` export that embeds the graph.

## Browser

A pre-built IIFE bundle ships at `dist/browser.js`, exposed through the `./browser`
package export. Loaded from a script tag it sets `window.RulesEngine`:

```html
<script src="https://unpkg.com/@codeforamerica/blueprint-rules-engine/dist/browser.js"></script>
<script>
  const nodes = window.RulesEngine.evaluate(graph, {
    order: { subtotal: 30, weightKg: 2, destinationCountry: 'US' },
  });
</script>
```

The bundle is an IIFE and exports nothing importable, so the global is the only way to
reach it. With a bundler, import `evaluate` from the package root instead — the global is
typed via `declare global` for the script-tag case.

## Known limitation: decimal precision

CEL has no exact decimal type, so `type: number` is evaluated in binary
floating point — `0.1 + 0.2` is `0.30000000000000004`. This only changes an
answer on exact-equality comparisons and long accumulation chains, not on
ordinary threshold tests.

For exactness, declare money as `type: integer` in cents.

## Conformance

This package is a reference implementation, not a mandated engine. What any engine must reproduce, and how to check one against it, is in [Rules Engine](docs/rules-engine.md#conformance).

## Related packages

- [`@codeforamerica/blueprint-core`](https://www.npmjs.com/package/@codeforamerica/blueprint-core) — compiles rulesets into graphs and resolves contracts
- [`@codeforamerica/blueprint-cli`](https://www.npmjs.com/package/@codeforamerica/blueprint-cli) — `blueprint-evaluate` runs rulesets from the command line; `blueprint-generate-ts-clients` emits typed per-ruleset clients
- [`@codeforamerica/blueprint-mock-server`](https://www.npmjs.com/package/@codeforamerica/blueprint-mock-server) — serves every ruleset's POST endpoint, at the path it declares
