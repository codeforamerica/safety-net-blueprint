---
description: "Dedicated Interview entity in intake — not a generic appointment type; scheduling owns mechanics, intake owns regulatory tracking."
status: accepted
---

# Interview entity model

## Context and Problem Statement

SNAP requires the agency to conduct an interview with the household before making an eligibility determination (7 CFR § 273.2(e)). This is a regulatory obligation tied to the application — it must be satisfied before the application can close, regardless of how many scheduling attempts are needed. An application may have three canceled appointments and still have an unsatisfied interview obligation. The interview obligation (has the SNAP requirement been satisfied?) is distinct from the scheduling mechanics (when and where is the appointment). If the obligation lives in the scheduling domain as a generic appointment type, scheduling must understand SNAP intake requirements. The decision is whether to model the regulatory obligation as a dedicated entity in intake or as a generic appointment record in the scheduling domain.

## Decision Drivers

- Pega Government Platform models the interview as a dedicated case type ("Interview") linked to the application — not a generic appointment. Cúram tracks interview completion as a milestone on the application record with separate scheduling for the meeting. Neither conflates the regulatory requirement with the scheduling event.
- A generic `appointment` entity with `type: interview` in the scheduling domain would require scheduling to know about SNAP regulatory requirements — coupling scheduling to intake policy. Scheduling should not need to know that a particular appointment type satisfies a federal regulatory obligation.
- The scheduling domain does not reference back to `Interview` — the dependency is one-directional (intake → scheduling). Scheduling creates appointments without knowing whether they are tied to an interview.

## Considered Options

- **(A)** Generic appointment with `type: interview` — no Interview entity in intake; scheduling domain owns the record; intake infers completion from scheduling events; couples scheduling to intake policy
- **(B)** ✓ Dedicated `Interview` entity in intake — intake owns the regulatory obligation; scheduling owns appointment mechanics; one-directional dependency (intake references scheduling appointment IDs); consistent with Pega and Cúram patterns

## Decision Outcome

Chosen option: B.

## More Information

From [intake-architecture](../intake-architecture.md).
