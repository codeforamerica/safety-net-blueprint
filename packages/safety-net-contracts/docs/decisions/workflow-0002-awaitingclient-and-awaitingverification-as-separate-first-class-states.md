---
description: "Federal regulations treat client-caused and agency-caused delays differently"
status: accepted
---

# `awaiting_client` and `awaiting_verification` as separate first-class states

## Context and Problem Statement

Whether to model waiting conditions as a single `on_hold` state with sub-reasons, or as separate first-class states.

## Decision Drivers

- Federal regulations treat client-caused delays and agency-caused delays differently for SLA accountability and regulatory reporting. (7 CFR § 273.2) Collapsing them into sub-reasons requires parsing sub-reason data to determine SLA behavior — fragile and easy to get wrong.
- ServiceNow collapses both into `on_hold` sub-reasons; first-class states enable distinct timer behavior and cleaner federal reporting without sub-reason parsing.

| Concept | Blueprint | JSM | ServiceNow | IBM Cúram |
|---|---|---|---|---|
| Waiting for client | `awaiting_client` | Waiting for Customer | On Hold / Awaiting Caller | Manual activity pending |
| Waiting for third-party | `awaiting_verification` | Pending | On Hold / Awaiting Evidence | Suspended process |

## Considered Options

- **(A)** Single `on_hold` state with sub-reasons
- **(B) ✓** Separate `awaiting_client` and `awaiting_verification` states with distinct SLA clock behavior and distinct domain events

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States can change an SLA type's `pauseWhen` via overlay — for example, to treat client non-response as the client's time rather than paused time.

From [workflow-architecture](../workflow-architecture.md).
