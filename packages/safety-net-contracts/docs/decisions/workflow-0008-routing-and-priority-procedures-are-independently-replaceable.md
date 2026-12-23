---
description: "Routing logic varies significantly across states"
status: accepted
---

# Routing and priority procedures are independently replaceable

## Context and Problem Statement

Whether routing and priority rules are embedded in the state machine or defined as separately replaceable procedures.

## Decision Drivers

- Routing logic varies significantly across states — program mix, geography, workload balancing, and organizational structure all affect assignment rules. Entangling routing with lifecycle logic would make both harder to change independently.

| | JSM | ServiceNow | Pega | Appian |
|---|---|---|---|---|
| Routing rules | Automation rules | Assignment rules | Push + Pull (Get Next Work) | Automated Case Routing |
| Priority rules | Field automation | SLA-based priority | Urgency (1–100) | KPI-based |

## Considered Options

- **(A)** Routing and priority logic embedded in the state machine
- **(B) ✓** Named procedures (`assignToQueue`, `setPriority`) defined in the state machine; states replace or overlay individual procedures independently

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States replace or overlay individual procedures via the state machine overlay.

From [workflow-architecture](../workflow-architecture.md).
