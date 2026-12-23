---
description: "Federal SNAP regulations treat client-caused delays as excluded time"
status: superseded by workflow-0020
---

# `awaiting_*` states pause the SLA clock

## Context and Problem Statement

Whether waiting states use `slaClock: paused` or `slaClock: stopped`.

## Decision Drivers

- Federal SNAP regulations treat client-caused delays as excluded time — not as time that resets the agency's clock. (7 CFR § 273.2(f)) `paused` means the clock resumes from where it left off, preserving the original deadline. `stopped` would grant a fresh deadline on each block/resume cycle, distorting federal reporting.

| Concept | Blueprint | JSM | ServiceNow | IBM Cúram |
|---|---|---|---|---|
| Pause SLA | `slaClock: paused` on waiting states | "Pending" status excludes from SLA | On Hold sub-reasons pause SLA | Process-level SLA tracking |
| Stop SLA | `slaClock: stopped` on terminal states | Resolved / Closed | Resolved / Closed | Process completed |

## Considered Options

- **(A)** `slaClock: stopped` on waiting states — grants a fresh deadline on resume
- **(B) ✓** `slaClock: paused` on waiting states — clock resumes from the same point

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States that treat client non-response as the client's time to spend can override `slaClock` via overlay.

From [workflow-architecture](../workflow-architecture.md).
