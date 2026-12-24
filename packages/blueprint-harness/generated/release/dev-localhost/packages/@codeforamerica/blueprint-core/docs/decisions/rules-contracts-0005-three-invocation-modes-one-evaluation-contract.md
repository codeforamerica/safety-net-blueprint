---
description: "State machine step, standalone endpoint, and browser client all use the same contract"
status: accepted
---

# Three invocation modes, one evaluation contract

## Context and Problem Statement

How rulesets are invoked — whether to standardize on a single invocation model (server-side only, or browser-only) or to support multiple modes with a shared evaluation contract.

## Decision Drivers

- Different use cases require different invocation contexts. Browser-side progressive evaluation during data entry cannot wait for a server round-trip. Workflow-embedded evaluation during determination needs to run inside a state machine action. Direct API integration from adapters or partner systems needs a callable HTTP endpoint.
- A single evaluation contract (same input format, same output shape) across all three modes means rules can be tested anywhere, run anywhere, and produce consistent results everywhere. This is the same portability principle that drives the rest of the blueprint.
- All major cloud platforms (AWS Step Functions, Salesforce Flow, Azure Logic Apps) support rules evaluation both embedded in workflows and as callable endpoints. Browser-side evaluation is newer but increasingly common in modern benefits systems.

## Considered Options

- **(A)** Server-side only (state machine step + standalone endpoint)
- **(B)** ✓ Three modes — state machine `evaluate:` step, standalone endpoint, browser client — sharing one evaluation contract

## Decision Outcome

Chosen option: B.

## More Information

From [rules-contracts](../concepts/rules-contracts.md).
