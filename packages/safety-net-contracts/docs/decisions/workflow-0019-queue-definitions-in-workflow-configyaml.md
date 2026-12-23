---
description: "Queues are deployment-time configuration, not runtime data"
status: accepted
---

# Queue definitions in `workflow-config.yaml`

## Context and Problem Statement

Whether the baseline queue catalog is seed data for the mock server or a deployment-time configuration artifact that states can overlay.

## Decision Drivers

- All major vendors (JSM, ServiceNow, IBM Cúram, Appian, Salesforce Government Cloud) separate queue and category configuration from runtime case data. Queues are created by deployment, not by caseworkers at runtime.
- Seeding queues from mock server example YAML conflates test data with canonical deployment configuration — states have no overlay mechanism and must fork the file.

## Considered Options

- **(A)** Queue catalog as mock server seed data
- **(B) ✓** Queue definitions in `workflow-config.yaml`, following the same artifact pattern as `workflow-sla-types.yaml`; config-managed entries are seeded on startup and cannot be deleted via API

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States extend the queue catalog via overlay.

From [workflow-architecture](../workflow-architecture.md).
