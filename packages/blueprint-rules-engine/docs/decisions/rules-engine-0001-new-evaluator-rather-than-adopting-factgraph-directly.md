---
description: "Blueprint builds on FactGraph's model but uses CEL and YAML rather than FactGraph's XML format"
status: accepted
---

# New evaluator rather than adopting FactGraph directly

## Context and Problem Statement

Whether to adopt IRS Direct File's FactGraph system as the blueprint's rules engine, or to build a new evaluator that takes the same partial-evaluation model but uses a different authoring format and implementation language.

## Decision Drivers

- FactGraph is a well-designed system with genuine partial-evaluation support, and it is the direct inspiration for the blueprint's dependency graph model. Teams already familiar with IRS Direct File will recognize the concepts.
- FactGraph's rule authoring format is custom XML. The same logic that reads as `order.parcels.exists(p, p.weightKg >= 20 && !p.isExempt)` in CEL becomes deeply nested XML: `<GreaterThan><Left><CollectionSize><Filter path="...">...</Filter></CollectionSize></Left><Right><Int>0</Int></Right></GreaterThan>`. This format is difficult to read and audit without specialized tooling, and not something most engineers — or the analysts who own the rules — would author directly.
- CEL (Common Expression Language) is an open standard maintained by Google and the CNCF, used in Firebase, Google Cloud IAM, and Kubernetes. It is concise and widely understood — the same logic that takes many lines of nested XML in FactGraph is a single readable expression in CEL.
- FactGraph is implemented in Scala, which is a capable language but not widely adopted outside of organizations already invested in it. Teams extending or replacing the evaluator would need Scala expertise; the blueprint's evaluator is plain JavaScript.
- A FactGraph compatibility bridge (`toGraphWithFactGraph`, `toFactGraphXml`) lets a team run parity tests against the FactGraph engine or interoperate with IRS Direct File systems. It's a tool in the repository, [`tools/fact-graph.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-rules-engine/tools/fact-graph.js), and isn't part of the published package.

## Considered Options

- **(A)** Adopt FactGraph directly — use its XML format for rule authoring and its Scala engine for evaluation
- **(B)** ✓ Build on FactGraph's model — use the same dependency graph and partial-evaluation approach, with CEL expressions in YAML and a lightweight JavaScript evaluator; provide a FactGraph compatibility bridge for interoperability

## Decision Outcome

Chosen option: B.

## More Information

From [rules-engine](../rules-engine.md).
