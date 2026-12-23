---
description: "Business logic as contracts: rules in YAML that can be evaluated with incomplete data."
---

# Rules Contracts

Rules contracts are the feature that makes the Blueprint complete.

The blueprint already has two contract types: OpenAPI specs describe data — what resources exist, what operations are available, what fields they carry. State machine contracts describe lifecycle — what states an object moves through and what triggers drive those transitions. State machines support some business logic — guards can check whether a field is present, whether a status flag is set, whether a condition holds before a transition fires — but they aren't designed to express the complex reasoning that drives benefits decisions. Income calculations, categorical eligibility criteria, work requirement checks, and multi-fact household evaluations don't belong in a guard condition. Before rules contracts, that logic had nowhere to live in the contract layer — it was buried in adapter code or locked inside vendor systems, invisible and hard to change.

Rules contracts are the business logic layer. A state can now express the entire logic of a benefits determination — not as code in an adapter, not as configuration only a vendor can modify, but as a readable, diffable, testable, overlayable YAML file that any engineer can audit and any state can customize.

On top of that, rules contracts have a particularly powerful property: **partial evaluation**. The evaluator doesn't require complete data — it runs against whatever is known, returns what it can resolve, and traces exactly which inputs are still missing for everything it can't. That's what enables progressive intake interviews, real-time eligibility screening, and adaptive data collection. But partial evaluation is a feature of the rules layer; the reason the rules layer exists is to give program logic a home in the contract.

The two contract types work together: a state machine `evaluate:` step can invoke a ruleset mid-transition, using the result to drive subsequent guards and actions. The same ruleset also runs in the browser during intake, in the mock server during development, and as a standalone endpoint for direct integration. One contract, every context.

## The Model: Partial Evaluation

A ruleset is a directed acyclic graph of named facts. Each fact is either an **input** (a value the caller supplies) or a **derived fact** (computed from other facts via a CEL expression). The evaluator walks the graph in topological order and resolves each fact from its dependencies.

The key property is **partial evaluation**: the evaluator runs against incomplete data. This isn't a limitation — it's the design. Most real-world intake and determination flows involve incomplete information. An applicant doesn't arrive with all their documents. A caseworker doesn't have all the verification results. A recertification interview surfaces new circumstances mid-call. Partial evaluation is what makes rules useful in these situations.

Each fact resolves to one of four states: **complete** (a value is available), **placeholder** (computed from a policy default rather than real data), **missing** (one or more inputs are absent), or **error** (the expression failed).

For missing facts, the evaluator doesn't just say "something is missing." It traces back through the dependency graph and returns the **specific input paths needed to resolve each pending output**. This is what enables progressive data collection: a UI calls the evaluator with whatever is known so far, and the response tells it exactly which facts to collect next to unlock the pending determinations — not "please fill out the whole form" but "to determine eligibility, we still need household income and housing expenses."

That only works if "we haven't asked yet" is distinguishable from "we asked, and there is nothing." So the contract treats the two differently:

| input | meaning | result |
|---|---|---|
| absent | not yet asked | `missing`, naming the path |
| `null` | asked; none | resolves — an empty collection, `placeholder` |
| `[]` | asked; none | resolves — `complete` |
| a field one list item doesn't have | not yet asked, for that item | `missing`, naming the item at its position (`$.household.members[1].age`) — unless the answer is settled without it: `exists` with another item true, `all` with another item false, or a predicate decided by its other operands |

The distinction is deliberate, and it is the one an engine is most likely to collapse. Reading an uncollected list as empty makes `exists(m, m.age >= 18)` answer `false` for a household whose members were never asked about — a confident wrong answer, and one that leaves a progressive interview with nothing to ask for. Absent is a question; null is an answer. The same holds inside a list: a member added before their age is known leaves "is anyone an adult" unanswered, not "no", until another member settles it.

An engine that does not draw this distinction will produce different determinations from the same inputs, so it is part of the evaluation contract rather than an implementation detail. The executable form lives in `packages/blueprint-rules-engine/tests/conformance/cases.json` — a graph, inputs, and the nodes any engine must produce — which is what a replacement engine checks itself against (see [Decision 4](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md), and [Conformance](../../../blueprint-rules-engine/docs/rules-engine.md#conformance)).

Few rules models support this. DMN returns a result or fails. Traditional rules engines require full input before evaluation. FactGraph (IRS) is the only widely known prior art — it is also a dependency graph model built around incompleteness — but it is heavyweight, authored in XML and implemented in Scala. The blueprint's evaluator takes the same model in a lighter form that runs on the server and in the browser.

---

## What This Enables

**Eligibility screening** — Run a ruleset against partial applicant data at the start of intake to identify which programs the household might qualify for, which eligibility probes to surface in the interview, and which verifications to request upfront.

**Progressive intake forms** — Instead of a fixed form, the UI asks only for the inputs needed to resolve the next batch of pending facts. Simple households get short flows. Complex ones get targeted follow-up. The rules drive the interview, not a static form definition.

**Recertification interview tools** — Before an interview, run the evaluator against the household's current record to identify which facts have changed or are inconsistent with what's on file. Surface only the probes that are actually triggered. A caseworker walks into a focused interview, not a generic checklist.

**Advisory evaluation during data entry** — Run the evaluator browser-side during intake without any server round-trip. As an applicant fills in fields, the UI can immediately show which determinations are already resolved, which are still pending, and what's needed to complete them.

**Any progressive narrowing problem** — The model isn't eligibility-specific. Any domain where the answer to "what do we need to know next?" depends on what's already known is a candidate: screening questionnaires, triage flows, document collection checklists, automated pre-qualification, risk scoring.

---

## Contract Artifacts

For how to author one, see the [Rules Guide](../guides/rules-guide.md).

Rules contracts produce two artifacts:

**`*-rules.yaml`** — The authored contract. Declares rulesets with inputs, outputs, and facts as CEL expressions. Inputs and outputs can reference shared schemas, giving OpenAPI specs and rules files a common type baseline. Unlike the graph file, the rules file depends on blueprint tooling — `$ref` resolution, overlay conventions, schema validation — and does not include the resolved dependency graph nodes and edges. It is not universally portable.

**`*-graph.yaml`** — The compiled artifact produced by the build pipeline. Contains the fully resolved dependency graph — all nodes, edges, and expressions — with no references to blueprint-specific types or tooling. This is what the evaluator runs against. Any rules engine that implements the graph schema can evaluate it, which is what makes the reference evaluator replaceable. States deploy the graph; they author the rules file.

Every ruleset has a standalone HTTP endpoint under its domain, at the path it declares; the endpoint is required, so a ruleset defined in the blueprint is always reachable through its API. The resolver documents a rules file's endpoints in an OpenAPI document generated beside it, so they are callable from any HTTP client and served by the mock server with no additional wiring. Rules contracts are otherwise orthogonal to OpenAPI specs: an OpenAPI spec never references a rules file, and a rules file needs no OpenAPI document to exist. Rules inputs and outputs reference the same shared schemas as OpenAPI specs, giving both a common type baseline without coupling the contract types to each other.

---

## Invocation Modes

Three invocation modes, one evaluation contract:

1. **State machine `evaluate:` step** — Evaluation embedded in a workflow. The step references a ruleset of the machine's own domain by name, maps context data to input paths, and binds the result for use in subsequent steps and guards. A ruleset's name is a name in its domain, so two domains can each have one of a name; a step naming one its domain doesn't have fails validation, naming the domain that has it.

2. **Standalone endpoint** — Every ruleset is evaluated at a POST endpoint under its domain, documented in the OpenAPI document the build generates from its rules file. See the [rules guide](../guides/rules-guide.md#endpoints) for where it is and how to move or remove it. Useful for direct integration from a frontend or adapter, or for testing with curl.

3. **Browser client** — The `blueprint-rules-engine` package includes a browser-compatible evaluator that runs the same compiled graph client-side with no server required. The same API works identically on the server and in the browser.

---

## Package Split

**`blueprint-core`** owns the rules schema, validation, and build pipeline integration — the same package that owns OpenAPI validation and state machine contracts.

**`blueprint-rules-engine`** is the evaluator, a **reference implementation** — the blueprint does not mandate a production evaluation engine. The graph schema and evaluation contract are the stable interfaces; the evaluator is one implementation of them. How it's built, how an engine shows it conforms, and the choices behind it are in [Rules Engine](../../../blueprint-rules-engine/docs/rules-engine.md).

---

## Validation

The validator checks rules contracts for schema correctness, `$ref` resolution, cycle detection, unreachable node detection, CEL expression syntax, and cross-artifact field consistency — `$.path` references in expressions must match field names on the referenced input schemas.

---

## Annotations and Policy Traceability

Rules contracts support annotations via the same format used across all contract types. Annotation files attach metadata to computed facts — regulatory citations, policy context, guidance text, or any other information a consumer needs to understand or display the fact. The Explorer renders annotations inline with the dependency graph, making the ruleset navigable and reviewable by non-engineers.

---

## Explorer Integration

The Explorer generates per-ruleset documentation pages from the compiled graph and annotation files. Each page includes an interactive dependency graph (click any node to trace its full upstream and downstream subgraph), a detail panel showing each fact's expression and policy annotations, and a live evaluation panel where example inputs can be navigated and modified. The browser-side evaluator runs directly in the page — no mock server required.

The Explorer makes rules reviewable by non-engineers. A policy analyst can load a ruleset, walk through a scenario, and verify that the probe logic matches the regulatory requirement — without a developer intermediary.

---

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Expression language](../decisions/rules-contracts-0001-expression-language.md) | CEL over DMN/FEEL, JSON Logic, and proprietary rule languages |
| 2 | [Partial evaluation as the core model](../decisions/rules-contracts-0002-partial-evaluation-as-the-core-model.md) | Evaluator runs against incomplete data and traces missing inputs — not a failure mode, a design goal |
| 3 | [Two-artifact split: authored vs. compiled](../decisions/rules-contracts-0003-two-artifact-split-authored-vs-compiled.md) | Authors work in `*-rules.yaml`; evaluator runs against compiled `*-graph.yaml` |
| 4 | [Reference implementation, not a mandated engine](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md) | Blueprint provides `blueprint-rules-engine` as a reference; states can replace it |
| 5 | [Three invocation modes, one evaluation contract](../decisions/rules-contracts-0005-three-invocation-modes-one-evaluation-contract.md) | State machine step, standalone endpoint, and browser client all use the same contract |
| 6 | [How the graph format grows](../decisions/rules-contracts-0006-how-the-graph-format-grows.md) | A graph declares its format edition as `major.minor`; the format grows by adding, and an engine refuses an edition it doesn't know |

---

