---
description: "Keep the submitted event lean; Intake reads member-program data directly from its own records when seeding Eligibility."
status: accepted
---

# Application submitted event payload — lean vs. enriched

## Context and Problem Statement

Whether `intake.application.submitted` should include full per-member program data — each member's demographics, income, and applied-for programs — so downstream consumers can act without querying Intake, or whether the payload should remain lean (`programs`, `memberIds` only) and consumers query Intake directly for detail they need.

## Decision Drivers

- `intake.application.submitted` is consumed by many domains: workflow (task creation), eligibility (seeding Determination and Decisions), client management (person matching), communications (confirmation notice), data exchange (initiating checks). Adding per-member data grows the event schema significantly and couples every consumer to Intake's member data model.
- Changes to member fields (adding a field, renaming a property) would become breaking changes for all event consumers under the enriched approach, not just those that use the changed fields.
- Intake seeding Eligibility at submission reads member data directly from its own records — the seeding is a cross-domain write executed by Intake's submission handler, not driven by event consumers reading the event payload. Intake has direct access to its own records and does not need to embed them in the event. See [Eligibility Decision 12](eligibility-0012-who-creates-determination-and-decision-records.md).
- The lean payload (`programs`, `memberIds`) gives downstream domains enough to correlate and query what they need without embedding Intake's internal data model in a shared contract.

## Considered Options

- **(A)** ✓ Keep the submitted event lean: `programs` (list of applied-for programs) and `memberIds` (list of household member IDs); Intake reads member data from its own records when seeding Eligibility
- **(B)** Enrich the submitted event with per-member program data so downstream consumers can act without querying Intake

## Decision Outcome

Chosen option: A.

## More Information

From [intake-architecture](../intake-architecture.md).
