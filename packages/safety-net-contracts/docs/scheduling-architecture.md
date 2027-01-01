---
description: "Appointments between staff and the people they serve."
---

# Scheduling Domain

## Overview

The scheduling domain manages appointments between staff and the people receiving benefits. Its API is create, read, update and delete only; there is no state machine.

Like every REST resource, Appointment sends [lifecycle events](../../blueprint-core/docs/conventions/events.md#lifecycle-events) when it's written: `scheduling.appointment.created`, `scheduling.appointment.updated` and `scheduling.appointment.deleted`. Intake subscribes to `scheduling.appointment.created` (see [Interview](#interview)).

## Appointment

A scheduled interaction between a staff member and a person at a given time. [Spec: `scheduling-openapi.yaml`](../src/domains/scheduling/scheduling-openapi.yaml)

| Field | Type | Industry Source |
|-------|------|-----------------|
| `id` | uuid, readOnly | Universal |
| `startAt` | date-time | [FHIR Appointment](https://hl7.org/fhir/appointment.html): `start`; [RFC 5545](https://datatracker.ietf.org/doc/html/rfc5545) iCalendar VEVENT: `DTSTART` |
| `endAt` | date-time | FHIR Appointment: `end`; RFC 5545: `DTEND` |
| `appointmentType` | string | FHIR Appointment: `appointmentType` (CodeableConcept — extensible, not a fixed enum) |
| `status` | enum | FHIR Appointment: proposed/booked/fulfilled/cancelled/noshow; RFC 5545: TENTATIVE/CONFIRMED/CANCELLED |
| `personId` | uuid (ref Person) | FHIR Appointment: `subject` (the person the appointment is about, distinct from `participant`) |
| `assignedToId` | uuid (ref User) | FHIR Appointment: `participant` where type = Practitioner; RFC 5545: `ORGANIZER` |
| `notes` | string | FHIR Appointment: `note` (Annotation[]); RFC 5545: `DESCRIPTION` |
| `createdAt` | date-time, readOnly | Universal; FHIR Appointment: `created` |
| `updatedAt` | date-time, readOnly | Universal; required by the [API conventions](../../blueprint-core/docs/conventions/resources.md) |

`startAt`, `endAt`, `appointmentType`, `status` and `personId` are required on create.

**Status values:** `scheduled`, `completed`, `canceled`, `no_show`

- `scheduled` = FHIR `booked`, `completed` = FHIR `fulfilled`, `canceled` = FHIR `cancelled`, `no_show` = FHIR `noshow`
- `no_show` is in the base because FHIR includes it as a core status and SNAP regulations ([7 CFR 273.2(e)(3)](https://www.ecfr.gov/current/title-7/section-273.2#p-273.2(e)(3))) require the agency to notify a household that misses its interview.
- Clients set `status` directly with PATCH. Nothing enforces which status can follow which.

**Key design decisions:**
- `appointmentType` is free text (string), not an enum — matches FHIR's extensible CodeableConcept pattern. States use their own values.
- Both `startAt` and `endAt` are required — both FHIR and iCalendar include start and end as core properties. An appointment without an end time cannot express duration.
- `personId` (subject) and `assignedToId` (practitioner) follow FHIR's separation of subject from participant.

## Interview

Intake keeps an Interview record per application (`/applications/{applicationId}/interview` in the Intake API) for the SNAP interview obligation, with an `appointments` list of Appointment IDs. Intake's state machine handles `scheduling.appointment.created` with its `linkAppointment` step, which adds the appointment to an Interview only when the event's data has `subjectType: interview` and a `subjectId`.

**Known gap:** Appointment has no `subjectType` or `subjectId` field, so an appointment can't name the interview it's for, and `linkAppointment` never links one.

## Planned

None of the following is built yet.

### Schedule

Staff/resource availability windows. Defines time periods a resource is available for booking.

- **Industry source:** [FHIR Schedule](https://hl7.org/fhir/schedule.html) — an actor's availability for a period of time
- Enables self-scheduling: clients see open windows and book within them

### Slot

Bookable time segments within a schedule. The smallest bookable unit — open, booked, or blocked.

- **Industry source:** [FHIR Slot](https://hl7.org/fhir/slot.html) — a time slot within a Schedule
- FHIR's scheduling module uses three entities as a triad: Schedule (availability), Slot (bookable units), Appointment (bookings)

### Appointment state machine and rules

| Artifact | Notes |
|----------|-------|
| State machine YAML | Appointment lifecycle (scheduled to completed, canceled, no_show) with guards and effects; `status` would then take its values from the state machine |
| Rules YAML | Scheduling rules (e.g., conflict detection, availability matching) |

## Not separate entities

| Concept | Rationale | Industry Basis |
|---------|-----------|----------------|
| **Interview** | Modeled as an `appointmentType` value, not a scheduling entity. The interview obligation itself — waiver, completion, the appointments made for it — is tracked by Intake's Interview record (see [Interview](#interview)). | FHIR has no separate Interview resource. [SNAP interview requirements](https://www.fns.usda.gov/snap/state/interview-toolkit/initiating/scheduling) (7 CFR 273.2) are a program requirement that drives scheduling, not a scheduling entity. |
| **Reminder** | Belongs in the Communication domain, not scheduling. | FHIR handles notifications via Communication resources. RFC 5545 nests VALARM inside VEVENT (not standalone). |

## Key Design Questions

- **Conflict detection** — Should the API prevent double-booking? If so, as a guard on create/update, or as a separate validation endpoint?
- **Automated reminders** — When an appointment is created, should the system automatically schedule reminders via the Communication domain?
- **Self-scheduling** — How do Schedule and Slot enable client-facing booking? What approval workflow is needed?
- **Rescheduling** — Is rescheduling an update to the existing appointment or a cancel-and-create pattern? FHIR supports both.
- **No-show handling** — What automated actions follow a `no_show` status, such as sending the missed-interview notice or offering a new appointment?

## Related Documents

| Document | Description |
|----------|-------------|
| [Domain Design](concepts/domain-design.md) | Scheduling section in the domain overview |
| [Case Management](case-management-architecture.md) | Staff assignments — closely related domain |
| [Workflow](workflow-architecture.md) | Task lifecycle — appointments may trigger tasks |
| [Communication](communication-architecture.md) | Reminders and notifications belong here |
| [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md) | Contract artifacts and the adapter pattern |
