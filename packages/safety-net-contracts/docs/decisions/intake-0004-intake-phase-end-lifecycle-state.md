---
description: "Caseworker-triggered event, no new state — each domain owns its own transitions."
status: accepted
---

# Intake phase end — lifecycle state

## Context and Problem Statement

The intake application reaches `closed` only after eligibility has determined all programs — but intake shouldn't depend on eligibility to write that transition; each domain owns its own state. The caseworker also has a meaningful completion moment ("my part is done, ready for determination") that downstream systems need to react to. The decision is how to surface that signal and how the application reaches `closed` without coupling intake's lifecycle to the eligibility domain.

## Decision Drivers

- Processing clocks start at submission, not at "intake complete" — the caseworker completion signal is an audit point, not a compliance trigger
- Each domain should own its own state transitions; having eligibility close the application directly couples intake's lifecycle to another domain
- A `pending_determination` state creates multi-program ambiguity (SNAP review may be complete while Medicaid automated processing is still running) and implies eligibility can't begin until intake signals ready — but expedited screening already runs before caseworker review

## Considered Options

- **(A)** No explicit signal — application moves to `closed` when intake's logic determines all programs are resolved; fluid boundary similar to Cúram
- **(B)** Explicit `pending_determination` state — caseworker transitions the application; intake emits `application.review_completed`; adds a state and a step
- **(C)** ✓ Caseworker-triggered event, no new state — caseworker action emits `application.review_completed` while the application stays `under_review`; intake subscribes to eligibility events and closes the application when all programs are determined; each domain owns its own state transitions

## Decision Outcome

Chosen option: C.

## More Information

From [intake-architecture](../intake-architecture.md).
