---
description: "NOA triggered at `intake.application.closed` — fires after all post-determination steps including supervisor approval"
status: accepted
---

# Notice of Action trigger

## Context and Problem Statement

Which event triggers the Notice of Action — whether the notice fires when the eligibility determination is complete or when intake closes the application.

## Decision Drivers

- The NOA must wait until both determination paths have fully converged: the auto path (Medicaid RTE) and the manual path (caseworker review and optional supervisor approval); sending the notice before supervisor approval could mean notifying the applicant of an outcome that gets revised
- `eligibility.determination.completed` fires when all Decisions are resolved, but supervisor approval (when required by state policy) happens after this event on the manual path — there is no contracted `determination.approved` event from workflow to signal completion
- `intake.application.closed` is intake's authoritative signal that all post-determination steps are complete; both paths converge here with no new events required; state configurations without supervisor approval close immediately after `eligibility.determination.completed`

## Considered Options

- **(A)** `eligibility.determination.completed` — fires when all Decisions are resolved; but fires before supervisor approval on the manual path; requires a new `determination.approved` event to handle the approval gate
- **(B)** ✓ `intake.application.closed` — fires after all post-determination steps are complete; supervisor approval gates the close on the manual path; both paths converge cleanly; no new events needed

## Decision Outcome

Chosen option: B.

## More Information

**Deferred:** Full implementation requires the Communications domain design (not yet designed) and an intake rule set that creates a notice resource at close. Tracked in #248.

From [eligibility-architecture](../eligibility-architecture.md).
