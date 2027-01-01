---
description: "Integer enables correct sort order; matches JSM, ServiceNow, IBM Cúram"
status: accepted
---

# Numeric integer priority

## Context and Problem Statement

How to represent task priority — as a string enum or a numeric integer — given that priority must sort correctly and drive the list endpoint default ordering.

## Decision Drivers

- String enums sort alphabetically, which produces the wrong urgency order: `expedited`, `high`, `low`, `normal` — placing `low` above `normal`. This makes a priority-first default sort impossible without special-case handling.
- All major platforms use numeric priority with lower numbers indicating higher urgency:

| Platform | Priority scale | Representation |
|---|---|---|
| Atlassian JSM | 1 (Highest) to 5 (Lowest) | Integer |
| ServiceNow | 1 (Critical) to 4 (Low) | Integer |
| IBM Cúram | 1 (Highest) to 5 (Lowest) | Integer |
| Pega | Urgency 1–100 | Integer |
| Salesforce Government Cloud | 1 (High) to 3 (Low) | Integer |

- Numeric representation enables correct ascending sort: `ORDER BY priority ASC` returns expedited (1) tasks before normal (3) tasks without special cases.
- Hybrid formats like `P1_Expedited` sort correctly by string prefix, but lose numeric expressiveness (arithmetic, range comparisons) and match no major platform's pattern.

## Considered Options

- **(A)** String enum (`expedited`, `high`, `normal`, `low`)
- **(B) ✓** Integer (1=expedited, 2=high, 3=normal, 4=low); lower number = higher urgency
- **(C)** Hybrid string (`P1_Expedited`, `P2_High`, etc.)

## Decision Outcome

Chosen option: B.

Integer (B). The list endpoint default sort is `priority,-createdAt` — ascending on priority surfaces the most urgent tasks first. The mapping is documented in the schema description field; UI layers map integers to labels.

## More Information

From [workflow-architecture](../workflow-architecture.md).
