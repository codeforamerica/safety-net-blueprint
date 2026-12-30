---
description: "Determination and Decision are exposed as queryable REST resources; Eligibility is the authoritative record"
status: accepted
---

# Determination REST query surface

## Context and Problem Statement

Whether Determination and Decision are exposed as queryable REST resources by the Eligibility domain, or kept internal with outcomes available only through events.

## Decision Drivers

- Without a queryable API, every consumer that needs the current determination state must either replay events or store its own copy; Intake, for one, then has no record of each person's outcome for each program, because there is no Eligibility record to point to
- Events propagate outcomes to subscribers at determination time; a REST surface provides the durable, auditable record for after-the-fact queries — audit reports, appeals, supervisory review, and state-to-federal reporting all require queryable records, not event replay
- Making Determination queryable resolves the single-source-of-truth question: Intake can reference a Decision by ID rather than storing a full copy of the outcome

## Considered Options

- **(A)** ✓ Determination and Decision are exposed as queryable REST resources; `eligibility-openapi.yaml` defines GET endpoints for both; events still propagate outcomes to subscribers for real-time reactions
- **(B)** Determination and Decision are internal only; eligibility outcomes are available exclusively through events; consuming domains store their own projections

## Decision Outcome

Chosen option: A.

Option A is the correct answer for a domain that must support audit, appeals, and federal reporting. Option B pushes the burden of state management onto every consumer and reproduces the distributed consistency problem: each domain keeps its own copy of each person's outcome for each program, and the copies can disagree.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
