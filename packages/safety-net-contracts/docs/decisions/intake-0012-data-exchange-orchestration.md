---
description: "Intake rules create `data-exchange/service-calls` resources — data exchange stays generic; field mapping lives in rules."
status: accepted
---

# Data exchange orchestration

## Context and Problem Statement

Electronic verification service calls (FDSH, IEVS, SAVE) require intake's `ApplicationMember` data to be transformed into each service's specific request format. If data exchange handles that transformation, it must understand `ApplicationMember` schemas — coupling two domains that should be independent. If intake fires calls directly, it must know the data exchange API surface. The question is where the field mapping and service selection logic lives, and how to keep data exchange as a generic, domain-agnostic service while still giving it the correct payload for each member.

## Decision Drivers

- Data exchange should not need to know about intake's data model — coupling domains makes each harder to evolve independently
- The rules engine already solves this pattern for workflow task creation and checklist generation; `createResource` with field mappings handles orchestration without a dedicated layer
- Defining the fan-out in intake rules makes it a contracted, auditable, state-customizable artifact; hidden in a data exchange adapter it would be opaque and un-overlayable

## Decision Outcome

Chosen option: Rules-engine-driven via createResource.

Intake rules create `data-exchange/service-calls` resources via `forEach` over the application's members, with member fields mapped into the service-specific request payload. Data exchange executes the call and emits a completion event. It has no knowledge of intake entities. The field mapping, service selection, and per-member fan-out live entirely in the rules contract, making them state-customizable.

## More Information

From [intake-architecture](../intake-architecture.md).
