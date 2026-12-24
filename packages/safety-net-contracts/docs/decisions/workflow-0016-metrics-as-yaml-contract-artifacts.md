---
description: "Metric definitions are explicit, versionable, and portable"
status: accepted
---

# Metrics as YAML contract artifacts

## Context and Problem Statement

Whether metric definitions are expressed as contract artifacts or configured in a proprietary GUI.

## Decision Drivers

- All major systems define metrics through proprietary GUIs — non-portable and not version-controlled. JSM (custom gadgets), ServiceNow (Performance Analytics), IBM Cúram (MIS reports), Salesforce (formula reports), Pega (Application Quality dashboards), Appian (Process HQ KPIs).
- Defining metrics as YAML artifacts makes measurement definitions explicit, versionable, and portable across state implementations.

## Considered Options

- **(A)** Metric definitions in a proprietary GUI or database
- **(B) ✓** Metrics as YAML contract artifacts in `workflow-metrics.yaml`; each metric declares `collection`, `aggregate`, and optional CEL `filter` (see [Decision 1](../../../blueprint-core/docs/decisions/behavioral-contract-dsl-0001-cel-as-the-expression-language.md) — CEL replaced JSON Logic across the full behavioral contract surface, metric filters included)

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States replace or extend `workflow-metrics.yaml` via overlay.

From [workflow-architecture](../workflow-architecture.md).
