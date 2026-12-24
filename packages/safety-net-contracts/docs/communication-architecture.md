---
description: "Messages an agency sends to the people it serves, starting with notices."
---

# Communication Domain

## Overview

The Communication domain covers messages an organization sends to the people
it serves, by email, text message, mail or a portal. Any domain can cause one;
Communication would react to that domain's events and handle delivery.

It does not hold the record of conversations: a transcript of who said what,
and when, is in its own separate set of contracts,
[Transcription](../../transcription/docs/transcription.md).

**Not built yet:** the domain has no REST paths, no state machine and no event
subscriptions. Its one event, `communication.notice.sent`, is declared as a
placeholder. Intake's handling of that event is built.

## Notices

The safety net contracts plan notices, official correspondence about an
application or case.

### Entity model

#### Notice (planned)

An official communication sent to a client. No schema yet.

### How notices are triggered

Communication is designed to send notices by subscribing to other domains'
events rather than receiving direct API calls. The producing domain emits an
event when its own state changes, and Communication would react. Adding a
notice type would need only a new subscription in Communication, with no
change to the producing domain.

This follows the framework's
[decision rule](../../blueprint-core/docs/concepts/inter-domain-communication.md#decision-rule):
use a command only when the caller needs a result to go on. The producing
domain doesn't need anything back from Communication, so it announces its own
state change as an event.

### Inbound: `intake.verification.created` (planned)

Communication would subscribe to this event, filtered to
`verificationType === 'document'`. When a document-type Verification is
created — either at application submission (e.g., residency) or as a fallback
after an inconclusive electronic check — Communication would send a document
request notice to the applicant.

### Inbound: other intake events (planned)

Communication would also subscribe to:

- `intake.application.submitted`, to send a notice confirming the application
  was received and its filing date.
- `intake.application.withdrawn`, to confirm a withdrawal.
- `intake.application.closed`, to send the notice of action with the
  eligibility outcome. It waits for the close rather than the eligibility
  result, so any supervisor approval has happened first; see
  [Eligibility Decision 10](decisions/eligibility-0010-notice-of-action-trigger.md).

Interview notices would come from Scheduling's appointment events.

### Outbound: `communication.notice.sent` (placeholder)

Emitted after a notice is sent. The channel and its schema are declared in
[`communication-asyncapi.yaml`](../src/domains/communication/communication-asyncapi.yaml);
nothing sends it yet.

The event's `subject` is the notice ID and its envelope `time` is when the
notice was sent. Its `data`:

| Field | Type | Notes |
|-------|------|-------|
| `type` | enum | `data.type`, the notice template, required — see `NoticeSentData` |
| `metadata` | object or null | Domain-keyed correlation context, echoed back from the triggering event (opaque to Communication) |

`metadata.intake.verificationId` carries the Intake Verification ID so Intake can correlate the notice back without a separate lookup.

**Intake reaction (built):** Intake subscribes to `communication.notice.sent`,
finds the Verification by `metadata.intake.verificationId`, and appends
`{ noticeId, type, sentAt }` to its `documentRequests[]`, taking `noticeId`
from the event's `subject` and `sentAt` from its `time`.

### Contract artifacts

In the safety net contract set, `safety-net-contracts/src/domains/communication/`.

| Artifact | Notes |
|----------|-------|
| OpenAPI spec | `communication-openapi.yaml` — shell spec with no paths, marked [`x-status: alpha`](../../blueprint-core/docs/conventions/extensions.md#x-status). |
| Event schemas | `communication-asyncapi.yaml` — `NoticeSentEvent`; `communication.notice.sent` is a placeholder until the notice resource and its state machine exist. |
| State machine YAML | Planned: notice lifecycle |
| Rules YAML | Planned: retry policies |
| Metrics YAML | Planned: delivery success rates, time-to-send |

### Key design decisions

- **Notices are triggered by events, not commands.** Other domains don't call
  Communication's API to send a notice; Communication subscribes to their
  events.

### Key design questions

- **Notice lifecycle** — What states and transitions does a notice go through? Which transitions require supervisor approval?
- **Delivery channels** — How are multiple delivery methods (postal, email, portal) modeled? Per-notice or per-delivery-record?
- **Template system** — How do notice templates connect to the `type` field and field metadata?
- **Retry behavior** — How are failed deliveries retried?

## References

- [Domain Design](concepts/domain-design.md) — Communication section in the domain overview
- [Transcription](../../transcription/docs/transcription.md) — transcripts of conversations, in their own separate set of contracts
- [Inter-Domain Communication](../../blueprint-core/docs/concepts/inter-domain-communication.md) — command vs. event decision rule
- [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md) — contract artifacts and the adapter pattern
