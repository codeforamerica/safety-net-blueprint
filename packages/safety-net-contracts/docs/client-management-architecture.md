---
description: "The system of record for people across applications and cases."
---

# Client Management Domain

## Overview

The Client Management domain is the system of record for **persons** — unique, de-duplicated individuals across all interactions with the safety net system. De-duplicated means one record per real person, however many applications or cases they appear in. The domain resolves identity across applications and cases, and makes person records available to other domains.

Today the domain is CRUD on Person (create, read, update and delete through `/persons`). Like every REST resource, Person sends [lifecycle events](../../blueprint-core/docs/conventions/events.md#lifecycle-events) when it's written: `client-management.person.created`, `client-management.person.updated` and `client-management.person.deleted`. Person matching, described below, is planned.

**Entities owned by this domain:**

- **Person** — a unique, de-duplicated individual record

## Entities

### Person

A unique individual, de-duplicated across applications and cases. Multiple applications may reference the same person; Client Management resolves that identity. [Spec: `client-management-openapi.yaml`](../src/domains/client-management/client-management-openapi.yaml) (`/persons`)

The schema has only `id`, `createdAt` and `updatedAt`, and accepts additional properties. Identity fields are not defined yet.

## Person Matching

When an application is submitted, Client Management would match each applying member to an existing person record.

**Not built yet:** Client Management does not subscribe to `intake.application.submitted`, fetch members, or emit `client-management.person.match_resolved`. The channel and its payload schemas are declared in [`client-management-asyncapi.yaml`](../src/domains/client-management/client-management-asyncapi.yaml) as a placeholder. Intake's side, handling the event, is built (see [How Intake uses the result](#how-intake-uses-the-result)).

### Inbound: `intake.application.submitted` (planned)

Intake emits this event on submission with the application as its subject and `programs`, `channel` and `memberIds` (all household members) as data. Client Management would fetch each member record from the Intake API and match only members who are applying for at least one program (`programsAppliedFor` is non-empty). Members with no programs — household members counted for size only — are skipped.

Client Management does not receive PII (personally identifiable information) from the event. It would call `GET /applications/{applicationId}/members/{memberId}` on the Intake API with appropriate authorization to retrieve the data it needs for matching: name, date of birth (DOB), Social Security number (SSN) and address. The framework leaves protecting sensitive event data to the implementation; see [Sensitive data in event payloads](../../blueprint-core/docs/concepts/inter-domain-communication.md#sensitive-data-in-event-payloads). Safety net goes further and keeps this PII off the event bus, which has more consumers and longer retention than a direct call; an authenticated API call carries it only to the consumer that needs it. See [Decision 1](decisions/client-management-0001-pii-stays-off-the-event-bus.md).

### Outbound: `client-management.person.match_resolved` (planned)

Client Management would emit one event per applying member after attempting to match. The event's `subject` is the `memberId` of the ApplicationMember the result is for. Its `data`:

| Field | Type | Notes |
|-------|------|-------|
| `matchType` | enum | `confirmed`, `review_required`, `no_match` |
| `candidates` | array of `PersonMatchCandidate` | Match candidates (see below) |

**`matchType` values:**

- `confirmed` — high-confidence match; `candidates` contains the single matched person
- `review_required` — one or more probable matches require caseworker review; `candidates` lists them; Client Management emits a follow-up event after review resolves
- `no_match` — no existing person found; `candidates` is empty; person creation is deferred (see [Decision 2](decisions/client-management-0002-no-person-record-created-on-no-match-at-application.md))

**`PersonMatchCandidate`:** `{ personId: uuid, confidenceScore: 0–1 }` — no PII. Intake calls the Client Management API if it needs display details (name, DOB) for the caseworker review UI.

`applicationId` is not in the event — the `memberId` subject is enough to correlate back to an application.

### How Intake uses the result

Intake owns `ApplicationMember`; Client Management owns `Person`. Intake's state machine handles `client-management.person.match_resolved`, both initial and follow-up events, by finding the member whose `id` is the event's subject and writing back to it:

- It always sets `personMatch` to `{ matchStatus, candidates }` (`candidates` is empty for `no_match`).
- It sets `personId` only on `confirmed`, to the first candidate's `personId`. A caseworker can set `personId` by hand when choosing from `review_required` candidates.

---

## Key Design Decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [PII stays off the event bus](decisions/client-management-0001-pii-stays-off-the-event-bus.md) | `intake.application.submitted` carries only `memberIds`; Client Management fetches PII for matching from the Intake API, not from the event. |
| 2 | [No person record created on no-match at application time](decisions/client-management-0002-no-person-record-created-on-no-match-at-application.md) | On `no_match`, no person record is created at submission; creation waits for a later event, such as case creation, and `personId` stays null. |
| 3 | [Match only applying members](decisions/client-management-0003-match-only-applying-members.md) | Only members applying for at least one program are matched; members counted for household size only are skipped. |
| 4 | [One `person.match_resolved` event per member](decisions/client-management-0004-one-personmatchresolved-event-per-member.md) | One event per member, as each resolves, with a follow-up event after caseworker review. |

## Key Design Questions

- **Post-case person merge** — if a duplicate is discovered after a case has been created, how is the merge propagated to Intake, Case Management, and Eligibility?
- **Person creation trigger** — what specific lifecycle event triggers person record creation for a `no_match` member? Case creation? Approval? To be settled as the Case Management domain is designed.
- **Matching resource** — what resource and state machine in Client Management will own a match attempt and send `person.match_resolved`, including the follow-up after caseworker review?

---

## Contract Artifacts

| Artifact | Notes |
|----------|-------|
| OpenAPI spec | `client-management-openapi.yaml` — Person CRUD, marked [`x-status: alpha`](../../blueprint-core/docs/conventions/extensions.md#x-status). |
| Event schemas | `client-management-asyncapi.yaml` — `client-management.person.match_resolved` is a placeholder channel, with `PersonMatchResolvedEvent` and `PersonMatchCandidate`, until the matching resource and its state machine exist. |
| Event subscriptions | None yet. Planned: `intake.application.submitted`. |
| Event publications | `client-management.person.created`, `.updated` and `.deleted` (lifecycle events). Planned: `client-management.person.match_resolved`. |
