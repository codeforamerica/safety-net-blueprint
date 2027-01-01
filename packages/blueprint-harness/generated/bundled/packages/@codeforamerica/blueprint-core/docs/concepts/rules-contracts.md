---
description: "Business logic as contracts: rules in YAML that can be evaluated with incomplete data."
---

# Rules Contracts

A rules contract says how a [domain](domains.md) makes a decision, such as a
shipping quote, a support ticket's priority, or whether an order gets a
discount. It's a YAML file that people can read, review in a diff, test, and
change with an [overlay](../guides/overlay-guide.md), rather than logic
written into adapter code or a vendor's configuration.

The blueprint's other contracts leave a gap that rules fill. An
[OpenAPI](contracts.md) document describes data: the resources a domain has,
the operations on them, and their fields. A
[state machine](behavioral-contract-dsl.md) describes a lifecycle: the states
a record moves through and what moves it. A state machine's guards can check
a condition before an action runs, such as whether a field is set, but they
aren't meant for logic that combines many values, such as a price worked out
from weight, distance and a customer's plan. That logic belongs in a rules
contract.

Rules contracts can also be evaluated with incomplete data: the evaluator
runs against whatever is known, returns what it can work out, and names the
inputs still needed for everything it can't. That makes rules useful while
data is still being collected, as well as once it's all in.

Rules and state machines work together: a state machine's `evaluate:` step
runs a ruleset during an action and uses the result in later steps and
guards. The same ruleset can also be evaluated at its own endpoint, on the
[mock server](../../../blueprint-mock-server/docs/mock-server.md), and in the
browser.

## The model: partial evaluation

A ruleset is a directed acyclic graph of named facts. Each fact is either an
**input** (a value the caller supplies) or a **derived fact** (computed from
other facts by a [CEL](https://cel.dev/) expression). The evaluator walks the
graph in dependency order and works out each fact from the facts it depends
on.

The evaluator runs against incomplete data by design. In many processes, data
arrives a piece at a time: a customer fills in a form over several steps, or
a value depends on a check that hasn't come back yet.

Each fact resolves to one of four states:

- **complete**: it has a value, and every input it read was supplied.
- **placeholder**: it has a value, but one that depends on a stand-in: an
  input that fell back to its declared default, a `null` list read as empty,
  or another fact that is itself a placeholder.
- **missing**: one or more inputs it needs are absent.
- **error**: its expression failed.

For a missing fact, the evaluator traces back through the graph and returns
the **input paths needed to resolve it**. A user interface can call the
evaluator with what it knows so far, and the response says which inputs to
ask for next: not "fill in the whole form", but "to work out the shipping
quote, we still need the package's weight and the delivery address."

That only works if "not asked yet" can be told apart from "asked, and there
is nothing." For a list input, the contract treats them differently:

| list input | meaning | result |
|---|---|---|
| absent | not yet asked | `missing`, naming the path |
| `null` | asked; none | resolves as an empty list, `placeholder` |
| `[]` | asked; none | resolves, `complete` |
| a field one list item doesn't have | not yet asked, for that item | `missing`, naming the item at its position (`$.order.items[1].weight`), unless the answer is settled without it: `exists` with another item true, `all` with another item false, or a condition decided by its other operands |

An engine is most likely to get this wrong by treating an absent list as
empty. Then `exists(i, i.weight > 30)` answers `false` for an order whose
items were never asked about: a confident wrong answer, and one that leaves
the form with nothing to ask for. For a list, absent is a question and
`null` is an answer. Any other input that is `null` counts as absent, and the
facts that need it are `missing`. The same holds inside a list: an item added before its weight is known
leaves "is any item heavy" unanswered, not "no", until another item settles
it.

An engine that doesn't draw this line gives different answers from the same
inputs, so the line is part of the evaluation contract, not an implementation
detail. The executable form is the rules engine's
[conformance cases](../../../blueprint-rules-engine/tests/conformance/cases.json): graphs,
inputs, and the results any engine must produce, which a replacement engine
checks itself against (see
[reference implementation, not a mandated engine](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md),
and [Conformance](../../../blueprint-rules-engine/docs/rules-engine.md#conformance)).

The model follows the IRS's FactGraph, also a dependency graph of facts built
to work with incomplete data. The evaluator's complete, placeholder and missing
states match FactGraph's three; error is the blueprint's own. The rules
engine's tests run the same graphs through both and compare the
results. FactGraph is authored in XML and implemented in Scala; the
blueprint's evaluator is a lighter JavaScript implementation that runs on a
server and in the browser. How other rules engines handle missing inputs is
compared in
[partial evaluation as the core model](../decisions/rules-contracts-0002-partial-evaluation-as-the-core-model.md).

## What it's for

- **Early answers.** Run a ruleset against the little that's known at the
  start of a process to see which outcomes are already possible or ruled out,
  and what to ask for first.
- **Forms that ask only what's needed.** Instead of a fixed form, a user
  interface asks only for the inputs that would resolve the facts still
  pending. Simple cases get short forms; complex ones get follow-up
  questions.
- **Checking a record before a review.** Run the evaluator against a record as
  it stands to find facts that have changed or don't agree, so a reviewer sees
  only what needs attention.
- **Answers while someone types.** Run the evaluator in the browser, with no
  request to a server, and show which answers are settled, which are pending,
  and what's needed to settle them.
- **Anything that narrows down step by step.** Wherever "what do we need to
  know next?" depends on what's known already: questionnaires, triage,
  document checklists, pre-qualification, risk scoring.

## Contract artifacts

For how to write one, see the [Rules Guide](../guides/rules-guide.md).

Rules contracts produce two files:

**`*-rules.yaml`** is the contract you write. It declares rulesets with
inputs, outputs, and facts as CEL expressions. Inputs and outputs can refer to
shared schemas, so OpenAPI documents and rules files use the same types. It
depends on the blueprint's tools, for `$ref` resolution, overlays and schema
validation, and doesn't include the resolved graph's nodes and edges, so it
isn't portable on its own.

**`*-graph.yaml`** is what the build compiles from it: the resolved
dependency graph, with all nodes, edges and expressions, and nothing that
depends on the blueprint's types or tools. This is what the evaluator runs.
Any rules engine that implements the graph schema can evaluate it, which is
what makes the reference evaluator replaceable. You write the rules file and
deploy the graph.

Every ruleset has its own HTTP endpoint under its domain, at the path it
declares. The endpoint is required, so a ruleset is always reachable through
its domain's API. The build documents a rules file's endpoints in an OpenAPI
document generated beside it, so they can be called from any HTTP client and
are served by the mock server with no further setup. Otherwise, rules and
OpenAPI documents are independent: an OpenAPI document never refers to a
rules file, and a rules file needs no OpenAPI document. They share schemas,
not references to each other.

## Invocation modes

Three ways to run a ruleset, with one evaluation contract:

1. **A state machine's `evaluate:` step.** The step names a ruleset of the
   machine's own domain, maps data to its inputs, and binds the result for
   later steps and guards. A ruleset's name belongs to its domain, so two
   domains can each have one of the same name; a step naming one its domain
   doesn't have fails validation, which names the domain that has it.

2. **Its own endpoint.** Every ruleset is evaluated at a POST endpoint under
   its domain, documented in the OpenAPI document the build generates from its
   rules file. See the [rules guide](../guides/rules-guide.md#endpoints) for
   the path and how to set it. Useful for calling from a user interface or an
   [adapter](adapters.md), or for testing with curl.

3. **In the browser.** The `blueprint-rules-engine` package's evaluator runs
   the same compiled graph in the browser, with no server, through the same
   API as on the server.

## Package split

**`blueprint-core`** owns the rules schema, validation, and the build step
that compiles graphs, as it does for OpenAPI documents and state machines.

**`blueprint-rules-engine`** is the evaluator, a **reference
implementation**: the blueprint doesn't require you to use it in production.
The graph schema and the evaluation contract are the stable interfaces; the
evaluator is one implementation of them. How it's built, how an engine shows
it conforms, and the choices behind it are in
[Rules Engine](../../../blueprint-rules-engine/docs/rules-engine.md).

## Validation

Validation checks a rules contract against its schema, and checks `$ref`
resolution, cycles, facts nothing uses, and CEL syntax. It doesn't check that
an expression's field names exist in the input schemas.
See [what validation checks](../guides/rules-guide.md#what-validation-checks).

## Annotations

Rules contracts take [annotations](contract-metadata.md) in the same format as
other contracts. An annotation file attaches information to a fact, such as a
citation for the business rule it implements, an explanation, or help text to show
beside it. The Explorer shows annotations beside the dependency graph, so
people who don't read code can review a ruleset.

## In the Explorer

The [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md) makes a
page for each ruleset from its compiled graph and annotation files: the
dependency graph, where clicking a fact shows what it depends on and what
depends on it, and a panel with each fact's expression and annotations. When
the Explorer
[runs the contracts in the page](../../../blueprint-explorer/docs/concepts/explorer.md#running-the-contracts-in-the-page),
the page can also evaluate the ruleset in the browser: you change the inputs
and see each fact worked out.

This lets someone who knows the rules but not the code check a ruleset: load
it, try some inputs, and confirm the logic does what the rules say.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Expression language](../decisions/rules-contracts-0001-expression-language.md) | CEL over DMN/FEEL, JSON Logic, and proprietary rule languages |
| 2 | [Partial evaluation as the core model](../decisions/rules-contracts-0002-partial-evaluation-as-the-core-model.md) | The evaluator runs against incomplete data and names missing inputs, by design |
| 3 | [Two-artifact split: authored vs. compiled](../decisions/rules-contracts-0003-two-artifact-split-authored-vs-compiled.md) | You write `*-rules.yaml`; the evaluator runs the compiled `*-graph.yaml` |
| 4 | [Reference implementation, not a mandated engine](../decisions/rules-contracts-0004-reference-implementation-not-a-mandated-engine.md) | The blueprint provides `blueprint-rules-engine` as a reference; you can replace it |
| 5 | [Three invocation modes, one evaluation contract](../decisions/rules-contracts-0005-three-invocation-modes-one-evaluation-contract.md) | A state machine step, an endpoint, and the browser all use the same contract |
| 6 | [How the graph format grows](../decisions/rules-contracts-0006-how-the-graph-format-grows.md) | A graph declares its format edition as `major.minor`; the format grows by adding, and an engine refuses an edition it doesn't know |
