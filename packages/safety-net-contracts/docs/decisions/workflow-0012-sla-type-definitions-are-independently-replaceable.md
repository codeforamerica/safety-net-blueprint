---
description: "Deadline values vary by program mix"
status: accepted
---

# SLA type definitions are independently replaceable

## Context and Problem Statement

Whether SLA deadline values are embedded in the state machine or defined in a separate file.

## Decision Drivers

- States with different program mixes need different deadline values. Embedding deadlines in the state machine would couple two concerns that change independently.
- JSM and ServiceNow store SLA definitions as separate database records, decoupled from workflow configuration.

## Considered Options

- **(A)** SLA deadline values embedded in the state machine YAML
- **(B) ✓** SLA type definitions in `workflow-sla-types.yaml`, separately from the state machine, independently replaceable per state

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States replace or extend SLA types via overlay.

From [workflow-architecture](../workflow-architecture.md).
