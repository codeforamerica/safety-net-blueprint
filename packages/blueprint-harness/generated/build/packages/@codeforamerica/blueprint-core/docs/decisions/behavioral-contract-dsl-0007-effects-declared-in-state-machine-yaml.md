---
description: "The contract is the specification — behavior is inspectable without reading code"
status: accepted
---

# Effects declared in state machine YAML

## Context and Problem Statement

Whether transition side effects are declared in the state machine contract or implemented per-endpoint in code.

## Decision Drivers

- Declaring effects in the contract makes behavior inspectable without reading code — a reviewer can understand what a transition does from the YAML alone.
- JSM and ServiceNow build audit records as a side effect of internal processing — the schema is implicit and not independently inspectable.

## Considered Options

- **(A)** Implement side effects per-endpoint in code
- **(B) ✓** Declare effects in state machine YAML; the engine executes them; the contract is the specification

Step types: `set` (update fields), `emit` (fire a domain event), `call` (invoke a named procedure), `create` (write a new record), `if`/`match` (conditional branching).

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States add effects to existing transitions via overlay.

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
