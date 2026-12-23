---
description: "The system of record for people across applications and cases."
---

# Client Management Domain

## Overview

The Client Management domain is the system of record for **persons** — unique, de-duplicated individuals across all interactions with the safety net system. It resolves identity across applications and cases, and makes person records available to other domains.

**Entities owned by this domain:**

- **Person** — a unique, de-duplicated individual record

## Entities

### Person

A unique individual, de-duplicated across applications and cases. Multiple applications may reference the same person; Client Management resolves that identity.

> Full schema TBD.

## Person Matching

When an application is submitted, Client Management attempts to match each applying member to an existing person record.

### Inbound: `intake.application.submitted`

Client Management subscribes to this event. The event carries `applicationId` and `memberIds` (all household members). Client Management fetches each member record from the Intake API and matches only members who are applying for at least one program (i.e., `programsApplyingFor` is non-empty). Members with no programs — household members counted for size only — are skipped.

Client Management does not receive PII from the event. It calls `GET /intake/applications/{applicationId}/members/{memberId}` with appropriate authorization to retrieve the data it needs for matching (name, DOB, SSN, address). PII is kept off the event bus because the event bus is lower-trust infrastructure: broader fan-out, longer retention, more consumers. Direct authenticated API calls carry PII only to the consumer that needs it.

### Outbound: `client-management.person.match_resolved`

Client Management emits one event per applying member after attempting to match:

| Field | Type | Notes |
|-------|------|-------|
| `memberId` | uuid | The ApplicationMember this result is for |
| `matchType` | enum | `confirmed`, `review_required`, `no_match` |
| `candidates` | array | Match candidates with confidence scores (see below) |

**`matchType` values:**

- `confirmed` — high-confidence match; `candidates` contains the single matched person
- `review_required` — one or more probable matches require caseworker review; `candidates` lists them with confidence scores; Client Management emits a follow-up event after review resolves
- `no_match` — no existing person found; `candidates` is empty; person creation is deferred (see Decision 2)

**Candidate shape:** `{ personId: uuid, confidence: 0–1 }` — no PII. Intake calls the Client Management API if it needs display details (name, DOB) for the caseworker review UI.

Intake's Application state machine handles both the initial and follow-up events. `applicationId` is not in the event payload — `memberId` alone is sufficient to correlate back to an application.

---

## Key Design Decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [PII stays off the event bus](decisions/client-management-0001-pii-stays-off-the-event-bus.md) | Whether `intake.application.submitted` should carry member PII (name, DOB, SSN, address) needed for person matching. |
| 2 | [No person record created on no-match at application time](decisions/client-management-0002-no-person-record-created-on-no-match-at-application.md) | Whether Client Management should auto-create a person record when no match is found at submission time. |
| 3 | [Match only applying members](decisions/client-management-0003-match-only-applying-members.md) | Whether all household members should be matched against person records, or only those applying for benefits. |
| 4 | [One `person.match_resolved` event per member](decisions/client-management-0004-one-personmatchresolved-event-per-member.md) | Whether to emit one event per application (all members resolved together) or one event per member as each resolves. |

## Key Design Questions

- **Post-case person merge** — if a duplicate is discovered after a case has been created, how is the merge propagated to Intake, Case Management, and Eligibility?
- **Person creation trigger** — what specific lifecycle event triggers person record creation for a `no_match` member? Case creation? Approval? TBD as the Case Management domain is designed.
- **Domain boundary for the ApplicationMember → Person mapping** — Intake owns `ApplicationMember`; Client Management owns `Person`. The resolved `personId` is written back to `ApplicationMember.personId` by Intake when it handles `person.match_resolved`.

---

## Contract Artifacts

| Artifact | Status | Notes |
|----------|--------|-------|
| OpenAPI spec | Alpha | `client-management-openapi.yaml` — Person CRUD. |
| Event schemas | Defined | `client-management-asyncapi.yaml` — `client-management.person.match_resolved` is a placeholder channel, with `PersonMatchResolvedEvent` and `PersonMatchCandidate`, until the matching resource and its state machine exist. |
| Event subscriptions | TBD | `intake.application.submitted` |
| Event publications | Defined | `client-management.person.match_resolved` |
