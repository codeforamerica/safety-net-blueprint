---
description: "The reference engine that evaluates compiled rules, and how any engine shows it conforms."
---

# Rules Engine

`blueprint-rules-engine` evaluates a compiled rules graph: a pure ESM package with no Node.js or DOM dependencies, browser-compatible by design. It's a **reference implementation** — the blueprint does not mandate a production evaluation engine. Any engine that satisfies the evaluation contract described in [Rules Contracts](../../blueprint-core/docs/concepts/rules-contracts.md) can replace it, such as a commercial rules engine or Drools.

## Usage

The examples use the `shippingQuote` ruleset from the
[Rules Guide](../../blueprint-core/docs/guides/rules-guide.md):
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

Inputs may be incomplete. No input makes `evaluate` throw, missing or of the wrong type; each fact reports what it could do. Only the graph itself can: its `formatVersion` names the edition of the graph format it's written in, and a graph newer than the engine supports, or of another major version, is refused with an error naming both.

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

### TypeScript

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

### In a browser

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

### Decimal precision

CEL has no exact decimal type, so `type: number` is evaluated in binary
floating point — `0.1 + 0.2` is `0.30000000000000004`. This only changes an
answer on exact-equality comparisons and long accumulation chains, not on
ordinary threshold tests.

For exactness, declare money as `type: integer` in cents.

## Conformance

Validation checks that a contract is well formed. Conformance checks that an *engine* behaves correctly — that the same graph and inputs produce the same results whichever engine runs them. [Rules Contracts, Decision 4](../../blueprint-core/docs/decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md) says the reference implementation is replaceable, and that only means something if a replacement has something concrete to satisfy.

| | |
|---|---|
| Corpus | [`tests/conformance/cases.json`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tests/conformance/cases.json) — graphs, inputs, and the nodes any engine must produce. Names no engine. |
| Report | [Rules conformance report](conformance.md) — results of running engines against the corpus, regenerated by [`tools/conformance-report.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tools/conformance-report.js) |

The corpus is data rather than code, because a second engine may not be written in JavaScript, and couldn't run a JavaScript test suite. It states the behaviors that are contract rather than implementation: the four states, placeholder propagation, what makes an input missing rather than empty, and how a bad input is reported. [`tests/conformance.test.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tests/conformance.test.js) is one runner over it; an engine in another language needs its own.

---

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [New evaluator rather than adopting FactGraph directly](decisions/rules-engine-0001-new-evaluator-rather-than-adopting-factgraph-directly.md) | Blueprint builds on FactGraph's model but uses CEL and YAML rather than FactGraph's XML format |
| 2 | [CEL library for blueprint-rules-engine](decisions/rules-engine-0002-cel-library-for-blueprint-rules-engine.md) | `@bufbuild/cel`, for its official conformance corpus and browser support |

---

