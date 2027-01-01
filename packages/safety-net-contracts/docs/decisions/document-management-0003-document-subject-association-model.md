---
description: "`DocumentLink` junction entity with `closedAt` for cross-program reuse and retention management."
status: accepted
---

# Document-subject association model

## Context and Problem Statement

How to track which program records a document belongs to — applications, cases, appeals, or others — so the same document can serve multiple programs and its retention period doesn't start until all of them are closed.

## Decision Drivers

- FNS policy supports reuse of documents across programs in a single application and across a household's applications over time. A model where each document belongs to exactly one application cannot support reuse without duplication — which creates retention management problems (which copy starts the clock?) and unnecessary storage cost.
- IBM FileNet IER, Laserfiche, and Hyland OnBase all support linking a document to multiple case objects — through case folders, shortcut references, or link tables respectively. All major government ECM platforms converge on a junction or link model for this reason.
- `DocumentLink.closedAt` is the trigger for closure-based retention types: when a subject closes, the system sets `closedAt` on all associated links. For documents linked to multiple subjects, each link has its own `closedAt`. For `case_closure` and `application_denial` triggers, retention starts from the latest `closedAt` across all links — the clock doesn't start until all associated subjects are closed.

## Considered Options

- **(A)** Direct FK on Document — `document.applicationId` or `document.caseId`; one subject per document
- **(B)** ✓ `DocumentLink` junction entity with `closedAt` — many-to-many with per-link retention tracking

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
