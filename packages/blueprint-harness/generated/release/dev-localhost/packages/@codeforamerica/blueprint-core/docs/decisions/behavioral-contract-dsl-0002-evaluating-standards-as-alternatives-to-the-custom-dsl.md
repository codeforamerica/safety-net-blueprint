---
description: "CNCF Serverless Workflow, BPMN 2.0, and CMMN were evaluated as alternatives. No standard covers all three DSL layers; the custom DSL is retained with vocabulary aligned to recognized concepts."
status: accepted
---

# Evaluating standards as alternatives to the custom DSL

## Context and Problem Statement

Whether to replace the custom behavioral contract DSL with an established standard, and if so which one — motivated by the concern that states adopting the blueprint must learn a novel vocabulary not grounded in any published standard.

The DSL covers three conceptually distinct layers: domain lifecycle (states/operations/guards), execution model (triggers/procedures/steps), and expression language. No single standard covers all three, which means any standard adoption is partial.

## Decision Drivers

*CNCF Serverless Workflow* (1.x) covers the execution model well: its tasks (`call`, `emit`, `listen`, `for`, `switch`, `set`, `try`, `wait`) map directly to triggers/procedures/steps, and CloudEvents integration is built in. Functions can be defined once and reused across workflows through catalogs. However, it has no concept of domain object lifecycle states — its statuses (`running`, `waiting`, `completed`, …) describe a workflow run, not persistent domain object statuses like `draft` or `submitted`. Its authentication covers the calls a workflow makes, not who may act on a record (guards, actors). The default expression language is jq, which has complex syntax. The project is at CNCF Sandbox level (the least mature CNCF tier) with limited production adoption. Adopting it for procedures while keeping a custom lifecycle layer would produce a hybrid with two formats in every state machine file — more complex, not less. The DSL borrows its names and shapes instead (see `packages/blueprint-core/docs/conventions/standards.md`).

*BPMN 2.0* is the dominant process standard, supported natively by Camunda, Activiti, jBPM, IBM BPM, and Zeebe. States using those engines could import BPMN and execute it directly. However, BPMN is XML-only with no YAML representation. Domain lifecycle states require mapping to implicit token positions in a process flow rather than explicit named object statuses. Authorization is not modeled natively. Equivalent logic is 3–4× more verbose than the current DSL.

*CMMN (Case Management Model and Notation)*, an OMG standard alongside BPMN, is specifically designed for knowledge-intensive case work. It defines stages (lifecycle phases), sentries (entry/exit conditions that function like guards), and case file items (domain objects) — the closest conceptual fit of any evaluated standard. However, CMMN is XML-only, is less widely adopted than BPMN, and its sentry model covers stage entry/exit conditions but not actor-based authorization. Primarily implemented in Camunda and IBM BPM.

*YAML-format BPMN:* No official YAML serialization of BPMN 2.0 exists. A custom YAML-to-BPMN transpiler would keep YAML readability and produce importable BPMN XML, but the lifecycle layer would still require custom vocabulary — and maintaining the transpiler is comparable in scope to maintaining the DSL schema.

## Considered Options

- **(A)** Adopt CNCF Serverless Workflow for execution layer — stops maintaining execution model spec, but lifecycle layer remains custom, no guard model, jq expressions
- **(B)** Adopt BPMN 2.0 — states using Camunda/Activiti could execute directly, but XML-only, lifecycle states are implicit in token position, no auth model
- **(C)** Adopt CMMN — closest domain model fit, but XML-only, limited adoption, no auth model
- **(D) ✓** Retain custom DSL, document alignment to recognized standards

## Decision Outcome

Chosen option: D.

Retain the custom DSL (D). The domain lifecycle layer has no standard equivalent — every major vendor (Salesforce, ServiceNow, IBM Cúram, Pega) treats domain lifecycle configuration as proprietary. Any standard adoption leaves the lifecycle layer custom regardless, producing a hybrid. The execution layer vocabulary (events, procedures, invoke, emit, forEach) is already aligned with CNCF concepts; this document makes that alignment explicit. The expression layer uses CEL (Decision 1). The concern driving the evaluation — that state developers must learn a novel vocabulary — is addressed by explicitly documenting how each DSL layer maps to recognized standards and concepts.

## More Information

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
