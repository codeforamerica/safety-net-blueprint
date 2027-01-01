---
description: "The rules that determine when to call an external service live in the calling domain, not in Data Exchange"
status: accepted
---

# Calling domains own subscription logic

## Context and Problem Statement

Whether the rules mapping domain events to external service calls live in Data Exchange or in the calling domain.

## Decision Drivers

- A rule such as "when a SNAP application is submitted, run an IEVS check" encodes program policy — knowledge that belongs in Eligibility, not in an integration layer.
- ServiceNow Integration Hub and Cúram Data Hub are pure service layers: the workflow or eligibility process that decides when to call them owns that logic; the hub only executes.
- If Data Exchange owned subscription rules, states would need to modify Data Exchange configuration to change when verifications are triggered, coupling program policy to the integration layer.

## Considered Options

- **(A)** Data Exchange owns subscription rules — `on:` triggers mapping domain events to service calls live in `data-exchange-rules.yaml`
- **(B) ✓** Calling domains own subscription rules — the `on:` triggers that initiate Data Exchange calls live in the calling domain's rules YAML; Data Exchange is a pure execution layer

## More Information

**Customization:** States configure when external service calls are triggered by overlaying the relevant calling domain's rules YAML.

From [data-exchange-architecture](../data-exchange-architecture.md).
