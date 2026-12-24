---
description: "One API surface and shared infrastructure serving multiple task types"
status: accepted
---

# Guards on `taskType` enable multiple lifecycles per state machine

## Context and Problem Statement

Whether task-type-specific states and transitions require separate state machine files and API resources, or can be expressed within a single state machine.

## Decision Drivers

- Requiring a separate state machine and API resource per task type would fragment the API surface and duplicate shared infrastructure (queues, SLA tracking, domain events, assignment rules).
- Pega (`caseTypeID`), Salesforce (`RecordTypeId`), and JSM (issue type) all scope available operations within a single object type's API.
- Task-type-specific transitions carry a guard checking `object.taskType`. Shared transitions (`cancel`, `set-priority`) carry no task type guard and apply to all types.

## Considered Options

- **(A)** Separate state machine file and API resource per task type
- **(B) ✓** Task-type-specific states and transitions added to the baseline state machine and guarded on `object.taskType`

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States add task-type-specific transitions and guards via overlay.

From [workflow-architecture](../workflow-architecture.md).
