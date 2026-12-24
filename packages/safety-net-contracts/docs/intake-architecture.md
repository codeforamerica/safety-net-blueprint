---
description: "Taking in an application: its process, regulations, data, events and lifecycle."
---

# Intake Domain: Design Reference

Industry research and design decisions for the intake domain, covering process, regulations, data model, events, and lifecycle. Informed by how major government benefits platforms implement intake for SNAP, Medicaid, and TANF, and by the federal regulations that govern each program.

**Systems compared:** IBM Cúram (Merative), Salesforce Public Sector Solutions, Pega Government Platform, CalSAWS/BenefitsCal, MAGI-in-the-Cloud (HHS), 18F SNAP API prototype, CMS Marketplace API

**Regulatory standards referenced:** 7 CFR Part 273 (SNAP), 42 CFR Part 435 (Medicaid/MAGI — Modified Adjusted Gross Income, the income rules for most Medicaid eligibility), ACA/MAGI household composition rules; TANF's intake rules are set mostly by each state

## Overview

The intake domain is responsible for capturing and structuring the data a household submits when applying for benefits. It does not determine eligibility, manage ongoing cases, or deliver benefits — those are downstream domain concerns. The intake phase begins when an application is filed (starting the regulatory clock) and ends when the application closes, after eligibility has decided. Data collection ends earlier, when the caseworker signals review is complete (interviews conducted, documents received, verification complete) — not when the applicant first clicks submit. This boundary follows the regulatory processing clock (7 CFR § 273.2, 42 CFR § 435.912), which starts at filing and runs until determination regardless of who collects the data — federal regulations make no distinction between client-submitted and caseworker-entered data for purposes of defining the application processing period.

The platforms compared draw a hard boundary between the intake phase and the case management phase — the blueprint follows the same pattern: the intake domain owns the application record; eligibility and case management own what happens after.

---

## Core design elements

**Hard domain boundary.** Intake owns data collection and structuring; eligibility owns evaluation. The handoff is an event (`intake.application.review_completed`), not a direct call — neither domain controls the other's state. One write crosses the boundary: when eligibility creates a Determination, intake creates its Decisions through eligibility's API, since intake holds who applies for what.

**Cross-domain data alignment.** Shapes more than one domain uses — income, employment, assets, health coverage, contact and identity — live in `src/common/schemas/`, and intake's sub-resources compose from them. `ApplicationMember` itself is defined in `intake-schema.yaml`. Eligibility's adapter request carries member data in these shapes (`MemberContext` in `eligibility-adapter-openapi.yaml`). Not built yet: eligibility's state machine sending it; the adapter calls it makes don't include member data.

**State machine-driven behavior.** Actions (explicit transitions) and event handlers (reactive logic triggered by events) drive all intake behavior — verification record creation, service call fan-outs, write-backs. Behavior is declared in the [state machine](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md) and customized via [overlay](../../blueprint-core/docs/guides/overlay-guide.md), not hardcoded in the domain service.

**Unified verification.** A single `Verification` entity and lifecycle covers both electronic checks and paper document requirements. This directly encodes the two-phase flow Medicaid's verification rules require (42 CFR § 435.952): electronic check first, document request only if the data can't be obtained electronically or doesn't match what was reported. This doc calls deciding from data the agency can get itself, without asking the household, the ex parte path.

**Neutral caseworker review surface.** The `ApplicationReview` composite view, a [composition](../../blueprint-core/docs/concepts/resource-composition.md), assembles current application state server-side. The front end organizes it for whatever review workflow the state uses; writes go through individual sub-resource endpoints.

---

## Program scope

The baseline covers programs administered through state human services agencies that share a common MAGI/income-maintenance intake pipeline. **SNAP**, **Medicaid/MAGI**, and **CHIP** are first-class programs — all three carry substantial federal intake requirements (processing deadlines, verification obligations, interview or ex parte rules) and are commonly administered together through a joint application. CHIP follows the same MAGI household composition methodology as Medicaid and is typically co-processed on the same application. Not built yet for CHIP: an application can list `chip`, but the submitted event and eligibility Decisions don't accept it, and intake creates no CHIP verifications.

**TANF** is supported as a thin baseline. Federal requirements are minimal: states have broad discretion over intake procedures, there is no federal interview requirement, and there is no prescribed processing deadline. TANF-specific intake customization is a state overlay concern.

Programs administered by federal agencies or separate state agency systems are out of scope: SSI and SSDI are administered by SSA; Medicare by CMS; unemployment insurance by state labor departments; housing assistance by housing authorities. Programs in the same administrative lane but using materially different intake models are also out of scope for the baseline — WIC uses clinical certification requiring a licensed professional; CCDF involves provider selection and provider agreements. These may be addressed in future domain designs.

---

## What happens during intake

The intake phase spans from filing through caseworker review and data collection. The key activities and their sequence:

1. **Filing** — applicant submits a minimally complete application; regulatory clock starts; workflow creates one review task for the application, covering all programs applied for
2. **Confirmation notice** — the agency sends an acknowledgment to the household confirming receipt of the application and the filing date; many states are required to provide this notice. Not built yet: communication doesn't subscribe to `intake.application.submitted`.
3. **Identity matching** — the agency attempts to match the applicant and household members to existing person records to prevent duplicate records and link to prior application history; intake records each result on the member when `client-management.person.match_resolved` arrives. Not built yet: the matching itself, in client management. See [Decision 7](decisions/intake-0007-person-identity-matching.md)
4. **Queue assignment and routing** — the review task is routed to a queue; the baseline sends SNAP-only applications to `snap-intake` and all others to `general-intake`, and states replace the rule to route on geography, workload or their own rules
5. **Automated eligibility determination (Medicaid)** — for MAGI Medicaid, the agency immediately attempts real-time eligibility (RTE) via the Federal Data Services Hub (FDSH) using SSA income data, IRS tax data, and citizenship/immigration status; if RTE succeeds, Medicaid is auto-approved or auto-denied with no caseworker involvement; if inconclusive, Medicaid proceeds to caseworker review; this runs before any caseworker action (42 CFR §§ 435.911, 435.952). Resolving it with no caseworker is the blueprint's choice; the rules require using the electronic data before asking the applicant for more. Eligibility starts this when the Medicaid Decision is created.
6. **Electronic data source checks** — at submission, intake's state machine creates a `Verification` for each obligation and a data exchange service call for each electronic one: FDSH SSA for identity and citizenship, FDSH VLP for immigration, and for income the IEVS sources (the Income and Eligibility Verification System: SSA IEVS, IRS IEVS, SWICA and UIB); results inform the caseworker's review but do not replace it
7. **Expedited screening** — for SNAP, the agency must identify households that qualify for expedited processing (7-day track) when they apply (7 CFR § 273.2(i)(2)); eligibility screens when the SNAP Decision is created, and intake sets `isExpedited` on the application when the household qualifies
8. **Caseworker review and data correction** — the caseworker reviews what the applicant submitted for accuracy and completeness; the caseworker may update, add, or correct application data on behalf of the household based on what they learn during the interview and document review
9. **Interview** — SNAP requires an interview at initial certification; some states waive this for renewals or specific populations; information gathered in the interview may result in updates to the application data (steps 8 and 9 are often interleaved)
10. **Document collection and verification** — the caseworker requests supporting documents; the applicant has at least 10 days to provide them (SNAP); documents may trigger further data corrections
11. **Data completion** — once the caseworker is satisfied that the application data is accurate and complete, the application is ready for eligibility determination; this is when the intake phase ends

---

## Regulatory requirements

### Processing clocks

Federal law sets maximum processing timelines that begin at application receipt — not when a caseworker picks up the application. The clock starts at filing regardless of how long it takes to assign the application to a worker.

**SNAP (7 CFR § 273.2(g)):** States must complete the eligibility determination within 30 calendar days of application receipt. The receipt date is the date the household submits a minimally complete application — one that includes at minimum the household's name, address, and a signature. For applications submitted through online portals after business hours, the receipt date is the next business day. Households that meet the expedited criteria (§ 273.2(i)) must be determined within 7 calendar days.

**Medicaid and CHIP (42 CFR § 435.912(c)(3)):** States must complete the eligibility determination within 45 calendar days of application receipt. When the applicant applies on the basis of disability, the deadline is 90 days. CHIP does not carry a separate federal deadline; states administer Medicaid and CHIP on a joint application and process both on the same timeline.

**TANF:** No federal processing deadline. States define their own timelines.

### Program-specific requirements

**SNAP (7 CFR § 273.2):**

The agency must interview the household at initial certification before making an eligibility determination (§ 273.2(e)(1)), even if all income and household data can be verified electronically. The state may use a telephone interview instead of a face-to-face one, for all households or some (§ 273.2(e)(2)), and must waive the face-to-face interview for a household made up entirely of SSI participants who can't appoint an authorized representative (§ 273.2(k)(2)(i)). The regulations don't provide for skipping the interview at initial certification altogether. The agency must notify the household of the interview date and time in writing, and document that the interview was completed before issuing any determination.

The agency must identify households that qualify for expedited processing when they apply (§ 273.2(i)(2)). Households that qualify must receive benefits within 7 days (§ 273.2(i)(3)). Screening uses only the data the household provided at submission. Before benefits are issued, the applicant's identity must still be verified (§ 273.2(i)(4)(i)(A)); the agency makes reasonable efforts to verify the rest, but other verification can be postponed rather than delay benefits (§ 273.2(i)(4)).

If the agency requests verification documents, the applicant must be given at least 10 days to provide them (§ 273.2(f)). The agency may not deny the application solely for failure to provide documents until that period has passed.

All household members must be listed on the application regardless of whether they are individually applying for benefits (§ 273.1). Members who are ineligible — for example, non-citizens who do not qualify for SNAP — must still be listed because their income and resources are counted when calculating the benefit amount for the rest of the household.

**Medicaid and CHIP (42 CFR §§ 435.911, 435.940–435.965):**

The agency must determine Medicaid or CHIP eligibility using data available from electronic sources — IRS tax records, SSA income and citizenship data, and federal hub data for immigration status (§§ 435.911, 435.948, 435.949, 435.956). When that data is reasonably compatible with what the applicant reported, the agency must determine eligibility from it, and may ask the applicant for more only when the data can't be obtained electronically or isn't reasonably compatible (§ 435.952(b)–(c)). This doc calls that the ex parte path, after the term for renewing coverage from data the agency already has (§ 435.916(a)(2)). The baseline resolves it without a caseworker; the regulations don't require that part.

No caseworker interview is federally required for Medicaid or CHIP. When the ex parte process cannot resolve the application, it routes to a caseworker for manual review — but no interview requirement attaches to that review.

When an electronic check returns an inconclusive result, the agency moves to the next step — requesting a document or routing for caseworker review — within the 45-day processing deadline (§ 435.912(c)(3)).

**TANF:**

Federal requirements for TANF intake are minimal. States have broad discretion over application procedures, interview requirements, and verification obligations. There is no federal mandate for automated determination, no prescribed interview structure, and no federal processing deadline. TANF-specific intake requirements are a state overlay concern.

### Verification requirements

Federal regulations prescribe which categories of information must be verified before certification and, for Medicaid and CHIP, whether electronic checks must be attempted before paper documents can be requested.

**SNAP (7 CFR § 273.2(f)):**

Before certifying a household, the agency must verify: the identity of the primary applicant; that the household resides in the state (verification is document-only — no electronic check exists for residency); citizenship or immigration status for each member applying for SNAP (non-citizens must document their immigration category); and income from all sources for all household members. States must also verify information that is questionable (§ 273.2(f)(2)), and may choose to verify other factors statewide or across a project area, though not case by case (§ 273.2(f)(3)). Not built yet: SNAP citizenship and immigration verifications; for SNAP, intake creates identity, income and residency obligations.

**Medicaid and CHIP (42 CFR § 435.940–435.965):**

The ex parte verification rule requires states to attempt electronic verification through designated federal data sources before requesting paper documents from the applicant. If an electronic source returns a conclusive result, the agency must use it — requesting a document when an electronic check is available and conclusive is not permitted. Only when an electronic source is unavailable or returns an inconclusive result may the agency request a paper document, and the agency must document that the electronic attempt was made.

Required electronic checks, in order of precedence:
- **Citizenship** — FDSH/SSA (`fdsh_ssa`) must be checked first; paper documents may be requested only if the check is inconclusive or unavailable
- **Immigration status** — FDSH VLP (`fdsh_vlp`) must be checked first; if inconclusive, USCIS SAVE (`save`) is checked next; paper documents are a last resort. Not built yet: the SAVE step; an inconclusive VLP result creates a document Verification.
- **Income** — IRS FDSH FTI (`fdsh_fti`) for tax-reported income, which eligibility calls for Medicaid ex parte rather than intake; SSA IEVS (`ssa_ievs`) for Social Security and SSI benefit income
- **Identity** — FDSH/SSA (`fdsh_ssa`)

**IEVS (7 CFR § 272.8):**

The Income and Eligibility Verification System lets a state agency request wage and benefit information from several sources — SWICA, SSA, the IRS and the UIB agency (§ 272.8(a)(1)) — but not all sources are real-time. The timing of each source determines whether it can be used at intake or only for ongoing case management:

- **SSA IEVS (SOLQ)** — real-time query; can run at application submission
- **IRS IEVS, SWICA (wage and employment records), UIB (unemployment benefits)** — batch-processed by the federal agencies on a quarterly cycle; results are not available at submission and are used for ongoing verification during case management, not initial certification. The baseline nonetheless calls all four for each income at submission; a state can drop the batch sources with an overlay.

**Domain boundary:** Intake initiates the verification-related electronic checks: at submission, and when a member or income is added to a submitted application. Eligibility makes its own calls for Medicaid ex parte and reacts to their results. See [Decision 14](decisions/intake-0014-existing-coverage-check-ownership.md) for why the Medicare coverage check (`fdsh_medicare`) and the current-income check (`fdsh_vci`) are eligibility's calls rather than intake's.

---

## Entity model

### Application

The root entity representing one submitted application from a household. All major platforms have an equivalent concept — an application-scoped record that is distinct from the downstream case or benefit assignment. No platform tracks the final determination (approved/denied) on the application itself; that lives on the program delivery case created after eligibility determination. The blueprint differs slightly: the application has no determination field, but each member records its eligibility outcomes in `programDeterminations`.

Key fields:
- `status` — `draft` (regulatory clock not running) | `submitted` (clock starts; workflow creates a task, and verification and eligibility begin) | `under_review` (caseworker active) | `pending_approval` (determination awaiting supervisor sign-off) | `withdrawn` (open tasks should be canceled and the household notified) | `closed` (intake complete). Terminal states: `withdrawn`, `closed`.
- `programsAppliedFor` — which programs the household intends to apply for (`snap`, `medicaid`, `chip`, `tanf`), used at submission for queue routing and to decide which verifications to create. Distinct from `ApplicationMember.programsAppliedFor`, which records which members are applying for which programs — the two must be kept consistent (a member cannot apply for a program not listed at the application level). Nothing enforces that yet.
- `isExpedited` — set when eligibility screening finds the household qualifies for expedited SNAP processing; null until then.
- `submittedAt` — the regulatory clock anchor, set by `submit`. SNAP's 30-day and Medicaid's 45-day processing deadlines run from this timestamp (7 CFR § 273.2, 42 CFR § 435.912). Not `createdAt` — a draft can be started and abandoned without starting the clock; the deadline starts when the application is formally filed.

See [Decision 2](decisions/intake-0002-programs-applied-for-placement.md), [Decision 3](decisions/intake-0003-authorized-representative-modeling.md), [Decision 4](decisions/intake-0004-intake-phase-end-lifecycle-state.md).

---

### ApplicationMember

A person linked to an application. May be the primary applicant, a household member applying for benefits, a household member counted but not applying, or an authorized representative. All major platforms have an equivalent member/participant record linked to the application.

SNAP requires all household members to be listed regardless of whether they are individually applying (7 CFR § 273.1).

Member data is organized by category — personal information, contact, citizenship, disability and other circumstances on the member; income, jobs, assets and expenses as sub-resources of the application — so states can overlay the parts relevant to their programs without touching everything else. The sub-resources compose from shared schemas in `src/common/schemas/`. `ApplicationMember` itself is defined in intake's schema; see [Decision 21](decisions/intake-0021-applicationmember-is-defined-in-intakes-schema.md).

Key fields:
- `roles` (array) — `primary_applicant`, `household_member`, `non_applying_member`, `authorized_representative`, `absent_parent`; supports multiple simultaneous roles. An authorized representative who lives in the household holds `[authorized_representative, household_member]`; a SNAP-only authorized rep (who must be a non-household-member per 7 CFR § 273.2(n)) holds `[authorized_representative]` alone. See [Decision 3](decisions/intake-0003-authorized-representative-modeling.md).

  The role says a member acts as a representative. The authorization itself is an `AuthorizedRepresentative` record, under `/applications/{applicationId}/authorized-representatives`: who the representative is (a member, a contact or an organization), which member appointed them, which programs it covers and whether they receive notices. A representative who isn't a member, such as an organization, has only that record.
- `programsAppliedFor` — per-member intent: which programs this specific member is applying for. Intake creates one eligibility Decision per member per program using this field — it determines who gets evaluated for what. Distinct from `Application.programsAppliedFor`, which is a household-level routing flag used at submission before member-level intent is relevant.
- `personId` — nullable reference to a client management Person, set when identity matching confirms a match; a caseworker can also set it. Null means unmatched or matching is still pending. `personMatch` holds the match status and candidates. Once set, downstream domains (eligibility, case management) can link to prior application history and existing case records for this person. See [Decision 7](decisions/intake-0007-person-identity-matching.md).
- `programDeterminations` — each eligibility outcome for this member, written back when a Decision is completed.

See [Decision 20](decisions/intake-0020-relationships-between-any-two-people-are-personrelationship-records.md), [Decision 2](decisions/intake-0002-programs-applied-for-placement.md), [Decision 3](decisions/intake-0003-authorized-representative-modeling.md), [Decision 7](decisions/intake-0007-person-identity-matching.md).

---

### Verification

A unified record representing one item on the household's verification checklist — covering both paper document requirements (e.g., provide a pay stub) and electronic service check results (e.g., an FDSH citizenship check). All major platforms converge on a unified verification concept that covers both types. See [Decision 13](decisions/intake-0013-unified-verification-entity.md) for the choice.

Verification records are created by state machine event handlers in response to intake events, not manually by caseworkers under normal circumstances. Household-level obligations (e.g., proof of residency) are linked to the application only. Member-level obligations (identity, citizenship, immigration) are also linked to the member, and income obligations to the income record.

Key fields:
- `sourceId` / `sourceType` — what's being verified. `sourceType` is `member` (`sourceId` is an ApplicationMember) or `income` (`sourceId` is an income record); both are null for household-level obligations such as proof of residency. The same entity and endpoint represent every scope.
- `verificationType` — `electronic` (a data exchange call is made) or `document` (a document is requested).
- `category` — the obligation type: `income | identity | residency | citizenship | immigration`. Determines which electronic service to call first (if any) and what documents to request as a fallback. `residency` is document-only — no electronic check exists (7 CFR § 273.2(f)(1)(vi)). `citizenship` and `immigration` trigger FDSH service calls before any document request is made.
- `status` — `pending` (not yet resolved) | `inconclusive` (electronic check returned insufficient data; document fallback triggered) | `satisfied` (verified) | `waived` | `cannot_verify`. The `pending → inconclusive → satisfied` path is the two-phase flow Medicaid's verification rules call for on citizenship and immigration (42 CFR §§ 435.952, 435.956(a)): electronic check first, document request only if inconclusive. An inconclusive or partial result marks the electronic obligation `inconclusive` and creates a new document-type `Verification` for the same subject. Not built yet: handling failed calls; they arrive as `data-exchange.call.failed` or `timed_out`, which intake doesn't subscribe to. A caseworker can also `waive` an obligation, `mark-cannot-verify` it, or accept an electronic result with `mark-accept`, which records `reviewedBy` and `reviewedAt`.
- `evidence[]` — sub-items accumulating both electronic results (service called, result received, timestamp) and document submissions (documentId, receivedAt) on the same record. `documentRequests[]` lists the notices sent asking for documents. A split model — electronic checks tracked separately from documents — would require caseworkers to consult two data structures to see the full verification state and would prevent a single lifecycle from covering both obligation types.

See [Decision 9](decisions/intake-0009-verification-checklist-generation.md), [Decision 13](decisions/intake-0013-unified-verification-entity.md).

---

### Interview

A regulatory tracking entity representing the required SNAP interview obligation for an application. Distinct from individual appointments — one interview requirement may involve multiple appointments due to rescheduling or no-shows. The caseworker attests which appointment satisfied the interview obligation by setting `completedAt`.

Intake owns this entity because the obligation is regulatory (7 CFR § 273.2(e)) and tied to the application lifecycle. The scheduling domain owns the appointment mechanics (time, location, confirmation, reminders). Intake tracks whether the regulatory requirement is satisfied, not the scheduling details.

Intake creates an Interview for every application, whatever its programs, when a caseworker claims its review task. It's served at `/applications/{applicationId}/interview`.

Key fields:
- `appointments` (array) — IDs of scheduling-domain appointments linked to this interview obligation. One-to-many: an interview requirement may span multiple appointments due to reschedules, no-shows, or missed connections. The Interview entity exists to track the obligation across these attempts — without it, there is no way to know whether the regulatory requirement has been satisfied when multiple appointments exist.
- `completedAt` — the caseworker's explicit attestation that the SNAP interview requirement (7 CFR § 273.2(e)) is satisfied. Not set automatically when an appointment ends — the caseworker designates which appointment completed the obligation. The scheduling domain tracks appointment end times; intake tracks regulatory compliance via this field.
- `waiverStatus` — `pending` (the default), `granted` or `denied`; `waiverReason` is expected when granted.

**Linkage constraint:** The `scheduling.appointment.created` subscription can link an appointment to the correct Interview only when the appointment carries `subjectType: interview` and `subjectId: {interviewId}`, which the scheduling system can fill in when the caseworker schedules from within the application context. Scheduling from a standalone module without that context produces an unlinked appointment. Not built yet: the Appointment has no `subjectType` or `subjectId` fields, so no appointment is linked.

See [Decision 10](decisions/intake-0010-interview-entity-model.md).

---

### Review progress

The per-section navigation state for the caseworker's review of an application, generated by the `applicationReview` sectionView composition as a [composition state resource](../../blueprint-core/docs/patterns/composition.md). One record per section, addressed at `/applications/{applicationId}/review-progress/{section}`, and one per item for sections backed by a collection, such as members, at `/applications/{applicationId}/review-progress/{section}/{itemId}`. A record is created by the first PUT or PATCH to it; until then, reads return `not_started`. Records are informational: they do not gate the `complete-review` transition, which states can optionally enforce via overlay. See [Decision 17](decisions/intake-0017-review-progress-is-a-composition-state-resource.md).

Key fields:
- `status` — `not_started | in_progress | complete | flagged`. The enum is overlay-extensible: states can add values like `needs_supervisor_review` for exception workflows without modifying the baseline contract. Status is navigation state only — `complete` does not gate the `complete-review` state machine transition in the baseline.
- `notes` — caseworker notes for this section, structured as `{ text: string, textFormat: plain | markdown | html }`, nullable. `text` holds the note content; `textFormat` controls how the client renders it (default `plain`). Scoped to the section by URL — written and read at the section's state endpoint alongside the section status. See [Decision 18](decisions/intake-0018-notes-are-a-field-on-section-review-progress.md).

---

### ApplicationReview

A read-only composite view assembled server-side for the caseworker review surface. Generated by the `applicationReview` sectionView composition at `/applications/{applicationId}/review`. Not a stored entity — assembled on request from the application's sub-resources. Exposes a section index at the root path and per-section panels at `/applications/{applicationId}/review/{section}`, each including the section's resource data alongside panel-level data (verifications, review progress state). The structure is neutral: it carries the data; the front end organizes it for whatever review workflow the state uses — per section or filtered by program.

Writes do not go through this endpoint. Each sub-resource retains its own write path. `ApplicationReview` is always current state; the history of events about the application itself is at `GET /platform/events?subject={applicationId}`. Events about its sub-resources have those records as their subjects.

See [Decision 16](decisions/intake-0016-review-surface-uses-the-composite-view-pattern.md).

---

## Application lifecycle

### States

Based on regulatory requirements and vendor consensus:

| State | Description |
|---|---|
| `draft` | Started but not yet submitted; no regulatory clock running |
| `submitted` | Formally submitted; regulatory clock starts |
| `under_review` | Assigned to a caseworker and being processed |
| `pending_approval` | Determination awaiting supervisor approval |
| `withdrawn` | Applicant voluntarily withdrew before determination |
| `closed` | Processing complete; determination made by eligibility domain |

**Implication for the data model:** Application data is mutable during `under_review`. The intake domain must support caseworker-initiated updates to application records, not just the applicant's initial submission. This has audit trail implications — changes made by caseworkers after submission should be distinguishable from the original submitted data. See [Audit trail pattern](../../blueprint-core/docs/concepts/inter-domain-communication.md#audit-trail-pattern).

### Key transitions

- **submit**: `draft` → `submitted` — applicant or caseworker files; sets `submittedAt`; the regulatory clock starts and workflow creates the review task
- **open**: `submitted` → `under_review` — system only; runs when a caseworker claims the application's review task (`workflow.task.claimed`); see [Decision 5](decisions/intake-0005-submitted-underreview-transition-trigger.md)
- **complete-review**: `under_review`, no state change — caseworker or supervisor signals data collection is complete; eligibility runs final determination; see [Decision 4](decisions/intake-0004-intake-phase-end-lifecycle-state.md)
- **submit-for-approval**: `under_review` → `pending_approval` — system only; routes the determination to a supervisor when the state's approval thresholds are met
- **approve-determination**: `pending_approval` → `closed` — supervisor approves the determination; sets `closedAt`
- **reject-determination**: `pending_approval` → `under_review` — supervisor rejects the determination and returns the application to the caseworker
- **close**: `under_review` → `closed` — caseworker, supervisor or system closes the application once every eligibility Decision is resolved; sets `closedAt`
- **withdraw**: `submitted` | `under_review` → `withdrawn` — applicant, caseworker or supervisor withdraws with a reason; sets `withdrawnAt`

`complete-review` ends data collection; `close` ends the intake phase, after eligibility has decided. When eligibility completes the Determination, intake closes an application that's under review, or would route it for approval instead: the baseline's approval condition is always false, and states replace it with their threshold through an overlay.

---

## Domain events

### Event types

The intake domain emits two kinds of events:

**Lifecycle transition events** — named, semantic events tied to application state changes or significant caseworker actions (e.g., submission, withdrawal, approval needed). Each carries a specific payload relevant to the transition.

**Generic resource events** — emitted on any create, update, or delete of the application or its sub-resources. These support audit and change-tracking consumers without requiring a named event for every data change. See [Domain events — scope](../../blueprint-core/docs/concepts/inter-domain-communication.md#domain-events--scope).

### Event catalog

Event names here leave off the `intake.` prefix: `application.submitted` is `intake.application.submitted`. Events are listed with the operational or regulatory need that drives them — the reason a downstream domain needs to react, not just what happens to trigger them.

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `application.submitted` | Submission starts the regulatory clock (SNAP 30-day, Medicaid 45-day). Downstream domains cannot begin work until they know an application has been filed and when. Carries `programs`, `channel` and `memberIds`. See [Decision 8](decisions/intake-0008-post-submission-program-routing-task-creation-and-automated-eligibility.md) for how routing differs by program. | `submit` | Workflow (creates the review task), Eligibility (creates the Determination), Intake (creates verifications) |
| `application.opened` | Signals that a caseworker has begun active review; supervisors tracking queue throughput need to know when review started vs. when it was filed. Carries `programs`. | `open` | — |
| `application.review_completed` | Caseworker signals that data collection is complete and the application is ready for eligibility determination. No state change — application stays `under_review` until intake receives eligibility outcomes and closes itself. Eligibility needs this event to know when to begin determination; without it, eligibility has no trigger distinct from submission. | `complete-review` | Eligibility (runs final determination) |
| `application.approval_needed` | A determination needs supervisor sign-off before the application closes. | `submit-for-approval` | Workflow (moves the review task to `pending_review` and creates a supervisor approval task) |
| `application.determination_rejected` | The supervisor rejected the determination; the caseworker must revise it. | `reject-determination` | Workflow (returns the review task to the caseworker and completes the approval task) |
| `application.closed` | Signals that intake is complete and the application has received an eligibility determination. | `close`, `approve-determination` | Workflow (completes or cancels the application's open tasks) |
| `application.withdrawn` | A withdrawn application must stop all in-flight processing immediately. Carries `reason`. | `withdraw` | Eligibility (withdraws the Determination) |

Verifications send their own events — `intake.verification.satisfied`, `inconclusive`, `waived`, `cannot_verify` and `accepted` — and every resource sends `created`, `updated` and `deleted` events, which intake itself uses for new members, incomes and verifications.

Not built yet:
- `application.submitted`: a confirmation notice from communication
- `application.opened`: nothing subscribes
- `application.withdrawn`: workflow cancelling open tasks, voiding scheduled interviews and document requests, and a withdrawal notice from communication. Failing to act on this event risks processing an application the household has abandoned.
- `application.closed`: case management creating a service delivery case when the application is approved

### Event subscriptions

Events from other domains that intake reacts to:

| Event | Why intake subscribes | Action |
|---|---|---|
| `workflow.task.claimed` | A caseworker claiming the intake review task signals they have begun active review — intake should reflect this in the application lifecycle. See [Decision 5](decisions/intake-0005-submitted-underreview-transition-trigger.md). | For an `application_review` task: `open` the application if it's `submitted`, and create its Interview |
| `intake.application.submitted` | Verification obligations start at submission. See [Decision 9](decisions/intake-0009-verification-checklist-generation.md). | Create Verifications for each program applied for: for SNAP, identity per member, income per income record, and a residency document; for Medicaid, citizenship and immigration per member |
| `intake.application_member.created`, `intake.income.created` | A member or income added after submission needs the same verifications as one present at submission. | Create the matching electronic Verifications, unless the application is a draft, withdrawn or closed |
| `intake.verification.created` | An electronic obligation needs its service calls. | Create a data exchange service call for each service the category uses |
| `eligibility.determination.created` | Eligibility needs one Decision for each member and program. See [Decision 19](decisions/intake-0019-application-submitted-event-payload-lean-vs-enriched.md). | Create a Decision per member per program in the member's `programsAppliedFor` |
| `eligibility.decision.completed` | Each outcome belongs on the member's record. | Append the outcome to the member's `programDeterminations` |
| `eligibility.determination.completed` | Eligibility signals that every Decision is resolved; the application can be closed. See [Decision 4](decisions/intake-0004-intake-phase-end-lifecycle-state.md). | For an application `under_review`: `close`, or `submit-for-approval` when the state's approval condition is met |
| `eligibility.determination.expedited` | SNAP requires a determination within 7 days for expedited households. Eligibility screening decides whether a household qualifies; intake records it on the application. | Set `isExpedited` on the application |
| `client-management.person.match_resolved` | Identity matching links members to existing person records. See [Decision 7](decisions/intake-0007-person-identity-matching.md). | Set `personMatch` on the member, and `personId` on a confirmed match |
| `communication.notice.sent` | A document request notice belongs on the obligation it asks about. | Append the notice to the Verification's `documentRequests[]` |
| `data-exchange.call.completed` | Ex parte rules require electronic verification before requesting paper documents. When an external service call returns a result, the state machine event handler transitions the affected `Verification` and appends an electronic evidence item — satisfied if conclusive, inconclusive if not; when inconclusive or partial, it creates a document-type Verification for the same subject. See [Decision 9](decisions/intake-0009-verification-checklist-generation.md), [Decision 11](decisions/intake-0011-external-service-verification-write-backs.md), [Decision 12](decisions/intake-0012-data-exchange-orchestration.md). | State machine event handler transitions `Verification`; appends electronic evidence item; creates a document-type `Verification` if not conclusive |
| `scheduling.appointment.created` | Intake must link each scheduled appointment to the correct Interview entity so the appointments array stays current. Required for caseworkers to see appointment history and for the interview completion flow to be traceable. See [Decision 10](decisions/intake-0010-interview-entity-model.md). | State machine event handler appends the appointmentId to `Interview.appointments` for the linked interview. Not built yet: the Appointment has no `subjectType`/`subjectId`, so the handler never matches |
| `document-management.document_version.created` | When a new document version is uploaded, intake's state machine evaluates whether the upload satisfies a pending verification obligation. Without this event, intake has no trigger to mark the `Verification` as satisfied when a document is received. | State machine event handler transitions the matching `Verification` record to `satisfied` and records the document ID in its `evidence` list. Not built yet: the event carries only `documentId` and `documentVersionId`, not the `metadata.intake.verificationId` the handler looks up, so it never matches |

Not built yet: client management and communication have no state machine, so nothing sends `client-management.person.match_resolved` or `communication.notice.sent` yet; intake's handlers for them are ready.

---

## Key design decisions

Quick reference — each decision is detailed in the section below.

| # | Decision | Summary |
|---|---|---|
| 1 | [Role vs. relationship on ApplicationMember](decisions/intake-0001-role-vs-relationship-on-applicationmember.md) | Role and relationship kept apart — no vendor conflates them. Superseded by Decision 20. |
| 2 | [Programs applied for — placement](decisions/intake-0002-programs-applied-for-placement.md) | Both application-level and member-level programs lists. |
| 3 | [Authorized representative — modeling](decisions/intake-0003-authorized-representative-modeling.md) | `roles` array on ApplicationMember — supports multiple simultaneous roles. |
| 4 | [Intake phase end — lifecycle state](decisions/intake-0004-intake-phase-end-lifecycle-state.md) | Caseworker-triggered event, no new state — each domain owns its own transitions. |
| 5 | [submitted → under_review transition trigger](decisions/intake-0005-submitted-underreview-transition-trigger.md) | Intake subscribes to `task.claimed` — one caseworker action triggers both domains. |
| 6 | [Member-to-member relationship matrix (MAGI)](decisions/intake-0006-member-to-member-relationship-matrix-magi.md) | Relationship to primary applicant only — sufficient for SNAP and most MAGI cases. Superseded by Decision 20. |
| 7 | [Person identity matching](decisions/intake-0007-person-identity-matching.md) | Matching triggered at submission; synchronous vs. asynchronous is an implementation choice. |
| 8 | [Post-submission program routing — task creation and automated eligibility](decisions/intake-0008-post-submission-program-routing-task-creation-and-automated-eligibility.md) | One intake task per application with per-program status — programs under automated processing marked at task creation. Built: one `application_review` task per application. Not built yet: per-program status on the task. |
| 9 | [Verification checklist generation](decisions/intake-0009-verification-checklist-generation.md) | Rules-driven `Verification` records cover both paper document requirements and electronic check obligations. |
| 10 | [Interview entity model](decisions/intake-0010-interview-entity-model.md) | Dedicated Interview entity in intake — not a generic appointment type; scheduling owns mechanics, intake owns regulatory tracking. |
| 11 | [External service verification write-backs](decisions/intake-0011-external-service-verification-write-backs.md) | Obligation status → `Verification` record; verified facts → `ApplicationMember` fields. Not built yet: writing verified facts to the member. |
| 12 | [Data exchange orchestration](decisions/intake-0012-data-exchange-orchestration.md) | Intake's state machine creates `data-exchange/service-calls` resources — data exchange stays generic; field mapping lives in rules. |
| 13 | [Unified Verification entity](decisions/intake-0013-unified-verification-entity.md) | Obligation-centric `Verification` entity — evidence accumulates as sub-items |
| 14 | [Existing coverage check ownership](decisions/intake-0014-existing-coverage-check-ownership.md) | fdsh_medicare and fdsh_vci are eligibility's calls — not intake Verification obligations. |
| 15 | [ApplicationMember composes from member.yaml](decisions/intake-0015-applicationmember-composes-from-memberyaml.md) | `allOf` composition — structural alignment with eligibility's MemberContext enforced by the schema hierarchy. Superseded by Decision 21. |
| 16 | [Review surface uses the composite view pattern](decisions/intake-0016-review-surface-uses-the-composite-view-pattern.md) | Server-assembled neutral composite — front end organizes for its workflow; writes still use sub-resource endpoints. |
| 17 | [Review-progress is a composition state resource](decisions/intake-0017-review-progress-is-a-composition-state-resource.md) | Per-section state generated by the review sectionView composition — navigation state kept separate from application and workflow entities. |
| 18 | [Notes are a field on section review progress](decisions/intake-0018-notes-are-a-field-on-section-review-progress.md) | `notes` object on ReviewProgress state — text content with format flag, section-scoped by URL, no separate resource. |
| 19 | [Application submitted event payload — lean vs. enriched](decisions/intake-0019-application-submitted-event-payload-lean-vs-enriched.md) | Keep the submitted event lean; Intake reads member-program data directly from its own records when seeding Eligibility. |
| 20 | [Relationships between any two people are PersonRelationship records](decisions/intake-0020-relationships-between-any-two-people-are-personrelationship-records.md) | A member's roles are on `ApplicationMember`; how any two people are related is a `PersonRelationship` record, stored in both directions |
| 21 | [ApplicationMember is defined in intake's schema](decisions/intake-0021-applicationmember-is-defined-in-intakes-schema.md) | Fields written out in `intake-schema.yaml`; intake and the eligibility adapter share the common schemas |

---

## Customization

### Baseline constraints

| Element | Reason | Decision |
|---|---|---|
| `Application.submittedAt` | Regulatory clock anchor — SNAP 30-day and Medicaid 45-day processing deadlines are measured from this timestamp | [Decision 4](decisions/intake-0004-intake-phase-end-lifecycle-state.md) |
| `Application.status` lifecycle states | Governs when downstream domains receive handoff events; removing states breaks cross-domain coordination | [Decision 4](decisions/intake-0004-intake-phase-end-lifecycle-state.md) |
| `ApplicationMember.roles` | Determines authorized representative legal authority and non-applying member handling; required for regulated benefit unit composition | [Decision 20](decisions/intake-0020-relationships-between-any-two-people-are-personrelationship-records.md) |
| `Verification.status` lifecycle | The verification checklist is a federal regulatory obligation (SNAP 7 CFR § 273.2(f)); removing status tracking collapses the ex parte and document-fallback resolution paths | [Decision 9](decisions/intake-0009-verification-checklist-generation.md) |
| `Interview.completedAt` and `waiverStatus` | Track the SNAP interview regulatory obligation (7 CFR § 273.2(e)(1)); removing them makes the obligation untrackable | [Decision 10](decisions/intake-0010-interview-entity-model.md) |

### Note text format

`ReviewProgress.notes.textFormat` accepts `plain`, `markdown`, or `html`. The baseline default is `plain`. States using a WYSIWYG note editor set `textFormat: html`; states using Markdown-based tooling set `textFormat: markdown`. No overlay change is needed — the field and all three values are present in the baseline contract. States that want to restrict permitted formats can narrow the `textFormat` enum via overlay.

---

## Out of scope

The following are explicitly not intake domain concerns:

| Capability | Domain | Notes |
|---|---|---|
| Eligibility determination | Eligibility | The intake domain collects and structures data; it does not run eligibility rules or produce approved/denied outcomes |
| Recertification / renewal | Case Management | Triggered by an existing case nearing expiration, not a new applicant event |
| Notices and communications | Communication | Intake does not own notice generation. Planned: the Communication domain subscribing to intake events (`application.submitted`, `application.withdrawn`) and sending notices |
| Document file storage and retrieval | Document Management | Intake owns verification obligation records (`Verification`); document management owns the actual file storage, retrieval, and retention lifecycle |
| Pre-screening / eligibility screening | Portal / UI layer | Pre-screening does not start the regulatory clock and is a portal concern; the intake domain lifecycle starts at application submission |
| Appointment scheduling mechanics | Scheduling | Intake owns the `Interview` entity (regulatory obligation); the scheduling domain owns appointments (time, location, confirmation, reminders). See [Decision 10](decisions/intake-0010-interview-entity-model.md). |
| TANF-specific intake | State overlay | Federal TANF requirements are minimal; TANF-specific intake customization is a state overlay concern. |
| Benefit delivery | Benefits (planned) | Planned for a benefits domain that doesn't exist yet |

---

## References

**Federal regulations:**
- [7 CFR § 273.2 — SNAP application processing](https://www.law.cornell.edu/cfr/text/7/273.2)
- [7 CFR § 273.1 — SNAP household definition](https://www.law.cornell.edu/cfr/text/7/273.1)
- [42 CFR § 435.912 — Medicaid application processing timelines](https://www.law.cornell.edu/cfr/text/42/435.912)
- [42 CFR § 435.603 — MAGI methodology, including household composition](https://www.law.cornell.edu/cfr/text/42/435.603)
- [CMS MAGI Conversion Methodology](https://www.medicaid.gov/medicaid/eligibility/downloads/magi-conversion-guide.pdf)

**Vendor documentation:**
- [IBM Cúram — Working with IEG](https://public.dhe.ibm.com/software/solutions/curam/6.0.4.0/en/Developers/WorkingWithCuramIntelligentEvidenceGathering.pdf)
- [IBM Cúram — Creating Datastore Schemas](https://public.dhe.ibm.com/software/solutions/curam/6.0.4.0/en/Developers/CreatingDatastoreSchemas.pdf)
- [Salesforce PSS — IndividualApplication object](https://developer.salesforce.com/docs/atlas.en-us.psc_api.meta/psc_api/sforce_api_objects_individualapplication.htm)
- [Salesforce PSS — PublicApplicationParticipant object](https://developer.salesforce.com/docs/atlas.en-us.psc_api.meta/psc_api/sforce_psc_api_objects_publicapplicationparticipant.htm)
- [Salesforce PSS — Benefit Management Data Model](https://developer.salesforce.com/docs/atlas.en-us.psc_api.meta/psc_api/psc_benefit_management_data_model.htm)
- [Pega Government Platform — Application Intake Features](https://docs.pega.com/bundle/pega-government-platform/page/pega-government-platform/product-overview/application_intake_features.html)
- [Pega — Household entity](https://docs.pega.com/pega-government-platform-85-implementation-guide/85/adding-field-existing-household-member-details)
- [CalSAWS — BenefitsCal API for IRT](https://www.calsaws.org/wp-content/uploads/2022/03/CA-235841-BenefitsCal-API-for-IRT.pdf)

**Open source and federal API references:**
- [HHSIDEAlab/medicaid_eligibility — MAGI-in-the-Cloud](https://github.com/HHSIDEAlab/medicaid_eligibility)
- [18F/snap-api-prototype](https://github.com/18F/snap-api-prototype)
- [CMS Marketplace API](https://developer.cms.gov/marketplace-api)

**Standards:**
- [CloudEvents 1.0 specification](https://cloudevents.io/)
