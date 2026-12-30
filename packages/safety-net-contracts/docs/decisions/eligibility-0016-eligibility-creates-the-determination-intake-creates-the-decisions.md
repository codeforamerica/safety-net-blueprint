---
description: "Eligibility creates the Determination on intake.application.submitted; Intake creates the Decisions on eligibility.determination.created"
status: accepted
---

# Eligibility creates the Determination, Intake creates the Decisions

## Context and Problem Statement

Which domain creates the Determination for a submitted application, and which
creates its Decisions, one per member per program applied for.
[Decision 12](eligibility-0012-who-creates-determination-and-decision-records.md)
chose to have Intake create both in its submission handler, each with a copy
of the application's data. The alternative is two steps, one in each domain.

## Decision Drivers

- The submitted event, `intake.application.submitted`, carries the
  application's `programs` and `memberIds`, enough for Eligibility to create
  the Determination, but not which member applies for which program. That's
  on each member's `programsAppliedFor`, in Intake's records.
- Intake reads its own records rather than having the event carry them
  ([Intake Decision 19](intake-0019-application-submitted-event-payload-lean-vs-enriched.md)).
- Eligibility's API has no operation to create a Determination, so only
  Eligibility's own state machine creates one. It does have one to create a
  Decision, `createDecision`, which Intake calls.
- The records carry no copy of the application's data for Intake to write,
  the copy Decision 12 relied on
  ([Decision 13](eligibility-0013-application-data-snapshot.md)), so nothing
  needs Intake to create the Determination.

## Considered Options

- **(A) ✓** Eligibility creates the Determination when it receives
  `intake.application.submitted`. Intake creates the Decisions when it
  receives `eligibility.determination.created`.
- **(B)** Intake creates the Determination and every Decision in its
  submission handler, as Decision 12 chose.

## Decision Outcome

Chosen option: A. Eligibility's state machine creates the Determination with
the application's id and programs, `in_progress`, and not flagged expedited.
Creating it sends `eligibility.determination.created`. Intake's state machine
then calls `createDecision` once for each of the application's members and
each program in that member's `programsAppliedFor`, each Decision `pending`.
Each Decision's creation sends `eligibility.decision.created`, which starts
SNAP's expedited screening or Medicaid's electronic checks
([Decision 14](eligibility-0014-evaluation-trigger-alignment.md)). This
replaces [Decision 12](eligibility-0012-who-creates-determination-and-decision-records.md).

### Consequences

Intake writes into Eligibility's domain through Eligibility's API, after
Eligibility has created the Determination. A Decision exists only once both
events have been handled, so screening starts after two steps, not one. A
member added to the application after submission gets no Decisions: nothing
creates them.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
