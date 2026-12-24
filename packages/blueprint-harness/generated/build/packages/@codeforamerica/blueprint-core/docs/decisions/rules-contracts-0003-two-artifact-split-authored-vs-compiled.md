---
description: "Authors work in `*-rules.yaml`; evaluator runs against compiled `*-graph.yaml`"
status: accepted
---

# Two-artifact split: authored vs. compiled

## Context and Problem Statement

Whether the evaluator runs against the authored `*-rules.yaml` file directly, or against a separate compiled graph artifact produced by the build pipeline.

## Decision Drivers

- Running against the authored file couples the evaluator to the rules authoring format, making it harder to evolve either independently. It also means every evaluator must implement overlay resolution, `$ref` expansion, and schema validation — work the build pipeline already does for other contract types.
- The `*-rules.yaml` file depends on blueprint-specific types and tooling, and does not include the resolved dependency graph nodes and edges — it is not universally portable. The `*-graph.yaml` contains the fully resolved graph with no blueprint dependencies: any rules engine that implements the graph schema can evaluate it. This is what makes the reference implementation replaceable (see [Decision 4](rules-contracts-0004-reference-implementation-not-a-mandated-engine.md)).
- A compiled graph artifact is analogous to what the build pipeline already produces for OpenAPI specs and state machines — a normalized, validated, deployment-ready form. States deploy the compiled artifact, not the source file.
- The compiled graph is what the Explorer visualizes and what the browser evaluator loads. Browsers should never receive raw rules files — only the compiled output.

## Considered Options

- **(A)** Evaluator reads `*-rules.yaml` directly
- **(B)** ✓ Build pipeline compiles `*-rules.yaml` → `*-graph.yaml`; evaluator runs against the compiled graph

## Decision Outcome

Chosen option: B.

## More Information

From [rules-contracts](../concepts/rules-contracts.md).
