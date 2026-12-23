---
description: "No default prevents silent regressions when new states are added"
status: superseded by workflow-0020
---

# `slaClock` required on every state

## Context and Problem Statement

Whether `slaClock` has a default value or must be explicitly declared on every state.

## Decision Drivers

- If `slaClock` had a default, new states added via overlay could silently inherit the wrong clock behavior — running when they should pause, or stopping when they should run.
- Requiring explicit declaration forces intentional choices and prevents silent regressions when states are added.

## Considered Options

- **(A)** `slaClock` defaults to `running`
- **(B) ✓** `slaClock` is required on every state with no default; the schema enforces this

## Decision Outcome

Chosen option: B.

## More Information

From [workflow-architecture](../workflow-architecture.md).
