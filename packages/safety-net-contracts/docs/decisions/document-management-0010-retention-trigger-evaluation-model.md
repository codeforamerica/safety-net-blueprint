---
description: "`retentionTrigger` stored as data on DocumentType; state machine evaluates it generically."
status: accepted
---

# Retention trigger evaluation model

## Context and Problem Statement

How to store and apply the rules for when a document's retention period starts, so states can set different rules per document type without changing the core system logic.

## Decision Drivers

- Laserfiche and Hyland OnBase implement "cutoff instructions" as a configurable field on the record series — the records engine evaluates the cutoff type generically. DoD 5015.2 uses the same data-driven "disposition instruction" model; the standard explicitly anticipates that different record series have different cutoff criteria.
- Hard-coding each trigger type as a separate state machine transition means adding a new trigger type requires a state machine contract change and an overlay update for every state that wants it.
- The four baseline types (`case_closure`, `application_denial`, `document_date`, `submission_date`) cover the common patterns; states in specialized programs may need additional types (e.g., `program_year_close`, `benefit_end_date`).

## Considered Options

- **(A)** State machine branches — each trigger type has its own transition guard; new types require state machine changes
- **(B)** ✓ Trigger as data — `DocumentType.retentionTrigger` evaluated by a single generic state machine guard; new trigger types added via overlay without modifying the state machine

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
