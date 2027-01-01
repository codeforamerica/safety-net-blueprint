---
description: "Regulatory deadlines are calendar days; staffing SLAs are business hours — conflating them produces incorrect enforcement"
status: accepted
---

# `calendarType` is explicit per timer transition

## Context and Problem Statement

How timer transitions express whether they use calendar days or business hours.

## Decision Drivers

- Regulatory deadlines (SNAP 30-day, Medicaid 45-day) are calendar days. Staffing SLAs are typically business hours. Conflating the two produces incorrect enforcement and federal reporting errors.
- JSM, ServiceNow, and IBM Cúram all make this configurable per SLA definition rather than global.
- Setting the wrong type silently miscalculates deadlines — making it explicit and required prevents silent errors.

## Considered Options

- **(A)** Global default calendar type, overridable
- **(B) ✓** `calendarType` is an explicit required field per timer transition: `calendar` for regulatory deadlines, `business` for staffing SLAs

Baseline timer transitions:

| Trigger | From | To | After | Relative to | Calendar type |
|---|---|---|---|---|---|
| `auto-escalate` | `pending` | `escalated` | 72h | `createdAt` | business |
| `auto-escalate-sla-warning` | `in_progress` | `escalated` | -48h | `slaDeadline` | calendar |
| `auto-escalate-sla-breach` | `pending`, `in_progress`, `escalated` | `escalated` | 0h | `slaDeadline` | calendar |
| `auto-cancel` | `awaiting_client` | `cancelled` | 30d | `blockedAt` | calendar |
| `auto-resume` | `awaiting_verification` | `in_progress` | 7d | `blockedAt` | calendar |

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** All durations are overlay points. `calendarType` can be overridden per transition.

From [workflow-architecture](../workflow-architecture.md).
