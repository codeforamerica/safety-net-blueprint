---
description: "Each transition is a named endpoint; PATCH is reserved for field updates — named triggers map to audit events and can carry action-specific request bodies"
status: accepted
---

# Named RPC transitions, not PATCH

## Context and Problem Statement

Whether state changes are triggered by named action endpoints or by PATCH requests on the governed resource.

## Decision Drivers

- PATCH requires the server to infer intent from a diff — what changed and whether it was authorized. Named triggers make intent explicit.
- Named triggers map cleanly to audit events, can carry an action-specific request body (e.g., a cancellation reason), and can be independently guarded.

| | Blueprint | JSM | ServiceNow | Camunda | Pega |
|---|---|---|---|---|---|
| Trigger | Named RPC endpoint | Status transition button | State flow trigger | Sequence flow / signal | Named flow action |
| Precondition | Guards | Validator condition | Condition script | Gateway condition | Decision rule |
| Side effect | `set`, `emit`, `call`, `create` | Post-function | Business Rule | Execution Listener | Declare Expressions |

## Considered Options

- **(A)** PATCH requests trigger state changes
- **(B) ✓** Each transition is a named RPC endpoint (`POST /{domain}/{resource}/{id}/{transitionId}`); PATCH is reserved for field updates

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States add new named transitions via overlay.

From [behavioral-contract-dsl](../concepts/behavioral-contract-dsl.md).
