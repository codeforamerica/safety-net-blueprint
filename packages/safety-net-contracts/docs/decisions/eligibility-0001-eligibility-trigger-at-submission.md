---
description: "Eligibility subscribes to the application submitted event rather than being called directly by Intake"
status: accepted
---

# Eligibility trigger at submission

## Context and Problem Statement

Whether Intake calls Eligibility directly via API at submission, or whether Eligibility subscribes to the application submitted event. The choice determines whether Intake has a runtime dependency on Eligibility — whether it must know Eligibility's endpoint, handle Eligibility being unavailable, and retry on failure.

## Considered Options

- **(A)** Intake calls Eligibility directly at submission; Eligibility responds synchronously; the submission is not confirmed until Eligibility acknowledges it
- **(B)** ✓ Eligibility subscribes to the application submitted event; Intake fires and does not wait; Eligibility handles its evaluation asynchronously

## Decision Outcome

Chosen option: B.

Option B keeps the domains decoupled. Under Option A, Intake must know Eligibility's endpoint, handle Eligibility being unavailable, and manage retries — adding operational complexity and a cross-domain runtime dependency for a call that Eligibility can initiate itself. Bounded context design favors letting each domain react to events rather than having calling domains orchestrate downstream work; a submission event is a natural integration point that lets Eligibility evolve, scale, and fail independently of Intake.

## More Information

From [eligibility-architecture](../eligibility-architecture.md).
