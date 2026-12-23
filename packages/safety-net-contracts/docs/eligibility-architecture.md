---
description: "Deciding whether each household member qualifies for each program they applied for."
---

# Eligibility Domain

The Eligibility domain covers the process of determining whether a household and its members qualify for benefits — from the moment an application is submitted through the final per-person, per-program Decision. Regulatory context references 7 CFR § 273.2 (SNAP), 42 CFR Part 435 (Medicaid/MAGI), and 45 CFR Part 261 (TANF).

## Overview

The Eligibility domain determines whether each member of a household qualifies for each program they applied for. It evaluates applications at submission and again when caseworker review is complete, applies program-specific eligibility rules, and publishes outcomes — expedited flags and Decisions — as events for downstream domains to act on. The domain does not collect application data, manage cases, or issue benefits; those are owned by Intake and Case Management.

The primary object the domain manages is the **Determination** — a per-application record that tracks the outcome of evaluating each eligible household member for each program applied for. A Determination contains one **Decision** per person-program combination; together, the Decisions represent the complete eligibility picture for the household.

Determination and Decision records are created by Intake at application submission, pre-populated with the application data the rules engine needs. Eligibility owns these records and is responsible for evaluating them — it does not create them. See [Decision 12](decisions/eligibility-0012-who-creates-determination-and-decision-records.md).

## What happens during eligibility determination

Eligibility evaluates in response to two triggers: application submission and caseworker review completion. At submission it runs expedited screening and, for Medicaid applications, electronic eligibility checks against federal data sources. For any Decisions that can be reached from that data alone, it records them immediately. The remaining Decisions are evaluated when caseworker review is signaled as complete. When all Decisions are resolved, the Determination is complete.

1. When an application is submitted, Eligibility evaluates whether the household meets the criteria for expedited SNAP processing — specifically, whether the household's combined income and resources are low enough to require a 7-day determination rather than the standard 30-day timeline. (7 CFR § 273.2(i)) This is a household-level result recorded on the Determination, not on any individual Decision. This evaluation uses only the information the household provided at submission; no additional verification or electronic data checks are required.

2. For applications that include Medicaid, Eligibility queries federal data sources — IRS records for MAGI income and federal hub data for existing Medicare or Medicaid coverage. (42 CFR § 435.911) When those checks return enough data to assess eligibility, the federal ex parte rule requires Eligibility to record a formal Medicaid Decision for that member immediately, without caseworker involvement: `approved` if the member meets program criteria, `denied` if not. When checks return insufficient data — unavailable, timed out, or conflicting — the Decision remains `pending` for caseworker review. The results of each electronic check are recorded on the Decision regardless of outcome, both for the audit trail required by federal regulation and to inform caseworker review. (42 CFR § 435.916) This step applies only to Medicaid; SNAP requires a caseworker interview before any Decision is recorded. (7 CFR § 273.2(e))

3. For any Decisions that cannot be reached at submission, Eligibility waits for a signal that the application is ready for determination. That signal is Intake's authoritative declaration that caseworker review is complete and all verifications are resolved — Eligibility trusts it without independently checking verification status. Upon receiving it, Eligibility applies program eligibility rules for each remaining Decision using the application data. See [Decision 8](decisions/eligibility-0008-eligibility-trust-boundary-with-intake.md).

4. When all Decisions in the Determination are resolved, Eligibility signals that the application is fully determined.

## Regulatory requirements

### Processing clocks

Eligibility determinations must be completed within the regulatory deadlines that start at application filing — not when a caseworker picks up the application or when all documents are received.

| Program | Deadline | Citation | Notes |
|---|---|---|---|
| SNAP standard | 30 calendar days | 7 CFR § 273.2(g)(1) | From application receipt date |
| SNAP expedited | 7 calendar days | 7 CFR § 273.2(i) | For households meeting expedited criteria |
| Medicaid standard | 45 calendar days | 42 CFR § 435.912 | From application receipt date |
| Medicaid disability | 90 calendar days | 42 CFR § 435.912(b) | When a disability determination is required |
| TANF | State-defined | 45 CFR Part 261 | No federal deadline |

### Medicaid ex parte rule

Federal law requires states to make a determination using available electronic data before requesting any additional information from the applicant. When a Medicaid applicant's data is sufficient — income from IRS records, citizenship and immigration status from federal hub data, existing coverage confirmed or ruled out — the state must make a determination automatically without caseworker involvement. Requesting documents or routing to a caseworker is permitted only when electronic checks are inconclusive or unavailable. (42 CFR § 435.911, 42 CFR § 435.916)

This rule applies only to Medicaid. It governs the determination step; a related but distinct rule (42 CFR § 435.940) governs the electronic verification step in Intake.

### SNAP expedited screening

Federal rules require the agency to determine within 1 business day whether a household qualifies for expedited (7-day) processing. (7 CFR § 273.2(i)) This evaluation uses only submitted income and resource data — no verification or caseworker review is required. The only submission-time evaluation for SNAP is this binary expedited flag; there is no equivalent electronic determination step for SNAP at submission.

Expedited criteria: households with gross monthly income below $150 and liquid resources at or below $100; migrant or seasonal farm workers with resources at or below $100; households whose combined income and resources fall below the monthly rent or mortgage and utility costs.

## Entity model

### Determination

The root entity tracking the eligibility outcome for one application. Created when the application is submitted and stays open until all person-program combinations are resolved. Status is derived from the aggregate state of its Decisions.

All major platforms have an equivalent application-level determination record that accumulates individual program decisions.

Key fields:
- `applicationId` — links the Determination to its application
- `status` — overall resolution state: `pending` | `in_progress` | `completed`
- `expeditedFlagged` — whether the household qualifies for expedited SNAP processing, as determined by SNAP expedited screening at submission. This is a household-level result — it evaluates the household's combined income and resources, not individual members — which is why it sits on the Determination rather than on any individual Decision. When true, Intake stores a copy on the Application for caseworker-facing display. See [Decision 3](decisions/eligibility-0003-ownership-of-expedited-screening.md).
- `householdSnapshot` — point-in-time copy of household-level application data (household composition, shelter costs, utilities, migrant/seasonal worker status, housing type) assembled by Intake when this record is created. Provides the data needed for expedited SNAP screening and household-level program evaluations without a live cross-domain query. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

See [Decision 2](decisions/eligibility-0002-determination-entity-model.md), [Decision 12](decisions/eligibility-0012-who-creates-determination-and-decision-records.md), [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

### Decision

A per-person, per-program outcome within a Determination. One Decision is created for each combination of household member and program applied for when the Determination begins; each is updated independently as the eligibility rules engine evaluates it.

A two-level model (Determination → Decision) is used because eligibility criteria, processing paths, timelines, and denial reasons differ by person and by program.

Key fields:
- `determinationId`, `memberId`, `program` — links the Decision to its Determination, the specific household member, and the program (e.g., `snap`, `medicaid`, `tanf`)
- `status` — current evaluation state: `pending` (not yet evaluated or electronic checks were inconclusive) | `approved` (member meets program criteria) | `denied` (evaluated; did not meet eligibility criteria — has appeal rights) | `ineligible` (categorically excluded before eligibility criteria apply, e.g., citizenship status for SNAP, age for TANF). `approved`, `denied`, and `ineligible` are terminal — no further evaluation occurs once a Decision reaches one of these states. `pending` is the only non-terminal state.
- `path` — which evaluation path reached this decision: `auto` (ex parte, no caseworker) or `manual` (caseworker review completed). Required for federal audit and CMS reporting; ex parte determinations must be distinguishable from caseworker-reviewed ones.
- `decidedAt` — when the decision was finalized; used to verify regulatory deadline compliance
- `denialReasonCode` — coded value required when status is `denied`; used to generate the Notice of Action and establish the basis for any appeal. Codes are program-specific and defined at implementation from federal reporting code sets (FNS for SNAP, CMS for Medicaid).
- `electronicChecks` — records of the electronic data calls made at submission for this Decision (service queried, result received, timestamp); present only for Medicaid Decisions where ex parte evaluation was attempted. Provides the audit trail required by 42 CFR § 435.916 and supports caseworker review of why a Decision was auto-resolved or left pending.
- `memberSnapshot` — point-in-time copy of this member's application data (demographics, income, expenses, assets, employment, health coverage) assembled by Intake when this record is created. Decision links back to its Determination for household-level data when the adapter needs it. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).
- `verificationSummary` — verification obligation statuses for this member and program; populated by Intake at record creation and refreshed from current Intake data at each evaluate call. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md), [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md).

See [Decision 2](decisions/eligibility-0002-determination-entity-model.md), [Decision 4](decisions/eligibility-0004-submission-time-electronic-evaluation-scope.md), [Decision 12](decisions/eligibility-0012-who-creates-determination-and-decision-records.md), [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

## Determination lifecycle

### States

| State | Description | SLA clock |
|---|---|---|
| `pending` | Determination created; evaluation not yet started | running |
| `in_progress` | Eligibility evaluation underway — electronic checks initiated at submission or rules engine running after caseworker review | running |
| `completed` | All person-program Decisions resolved | stopped |
| `withdrawn` | Application withdrawn before all Decisions resolved; pending Decisions are moot | stopped |

### Key transitions

- **Application submitted → `pending`** — Intake creates the Determination (and one Decision per member per applied-for program) as part of its submission handler, pre-populated with application data snapshots. Expedited SNAP screening begins immediately on Determination creation; Medicaid electronic checks begin on each Medicaid Decision's creation. See [Decision 1](decisions/eligibility-0001-eligibility-trigger-at-submission.md), [Decision 12](decisions/eligibility-0012-who-creates-determination-and-decision-records.md), [Decision 14](decisions/eligibility-0014-evaluation-trigger-alignment.md).
- **Evaluation begins → `in_progress`** — transitions when Eligibility starts evaluating: at submission when electronic checks are initiated (for Medicaid applications), or when the rules engine runs after caseworker review completes (for all remaining Decisions)
- **Caseworker-initiated evaluation** — a caseworker can trigger the rules engine at any point during review, either against all pending Decisions for a Determination (`POST /eligibility/determinations/{id}/evaluate`) or against a single Decision (`POST /eligibility/decisions/{id}/evaluate`). Trial runs return projected outcomes without updating Decision status or firing downstream events; official runs do both. Snapshots are refreshed from current Intake data before each run. See [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md).
- **Caseworker review completed → rules engine runs** — when Intake signals that review is complete, the rules engine evaluates all remaining undetermined combinations using the verified application data
- **All Decisions resolved → `completed`** — when the last pending Decision reaches a terminal state, the Determination moves to `completed` and the all-determined signal fires. See [Decision 5](decisions/eligibility-0005-all-determined-tracking.md).
- **Application withdrawn → `withdrawn`** — when Intake signals that the application has been withdrawn, the Determination moves to `withdrawn` regardless of how many Decisions are still pending; any already-resolved Decisions remain as the audit record.

## SLA and deadline management

Regulatory processing deadlines apply to the application as a whole — they run from the date of filing and govern how quickly the agency must complete the full process, not just the eligibility evaluation step. SLA definition, tracking, breach alerts, and escalation are owned by the Workflow domain. Eligibility's role is to communicate which track applies: it fires the expedited flag event at submission, and Workflow subscribes to switch the intake task to the appropriate SLA track.

| Regulatory deadline | Starts when | Deadline | Citation |
|---|---|---|---|
| Standard SNAP | Application filed | 30 calendar days | 7 CFR § 273.2(g)(1) |
| Expedited SNAP | Application filed | 7 calendar days | 7 CFR § 273.2(i) |
| Standard Medicaid | Application filed | 45 calendar days | 42 CFR § 435.912 |
| Disability Medicaid | Application filed | 90 calendar days | 42 CFR § 435.912(b) |

## Domain events

### Event types

The Eligibility domain emits three event types. One fires at submission when the expedited screening result is available. One fires each time a Decision reaches a terminal state — including Medicaid Decisions resolved automatically at submission. One fires when all Decisions in a Determination are resolved. All events follow the platform CloudEvents format.

### Event catalog

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `eligibility.determination.expedited` | SNAP requires the agency to notify caseworkers within 1 business day so the application can be prioritized (7 CFR § 273.2(i)); Workflow needs the flag to switch the intake task to the expedited SLA track | Expedited screening completes at submission and application meets criteria | Intake (set `isExpedited` on application), Workflow (apply expedited SLA track) |
| `eligibility.decision.completed` | Intake must record each decision outcome per-person per-program as it resolves; this event may fire multiple times — including at submission for Medicaid Decisions auto-resolved via ex parte evaluation | A Decision transitions to a terminal state (`approved`, `denied`, `ineligible`) | Intake |
| `eligibility.determination.completed` | Intake requires a single signal that the application is fully determined before closing it and triggering case creation. See [Decision 5](decisions/eligibility-0005-all-determined-tracking.md). | All Decisions in a Determination reach a terminal state | Intake |

Eligibility also subscribes to `application.withdrawn` from Intake. When an application is withdrawn, Eligibility moves the Determination to `withdrawn`; any already-resolved Decisions remain as the audit record.

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `eligibility-openapi.yaml` |
| State machine | `eligibility-state-machine.yaml` |
| Rules | `eligibility-rules.yaml` *(baseline; states customize via overlay)* |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Eligibility trigger at submission](decisions/eligibility-0001-eligibility-trigger-at-submission.md) | Eligibility subscribes to the application submitted event rather than being called directly by Intake |
| 2 | [Determination entity model](decisions/eligibility-0002-determination-entity-model.md) | Two-level: Determination per application contains Decisions per person per program |
| 3 | [Ownership of expedited screening](decisions/eligibility-0003-ownership-of-expedited-screening.md) | Eligibility owns the expedited screening evaluation; Intake and Workflow react to the result via event |
| 4 | [Submission-time electronic evaluation scope](decisions/eligibility-0004-submission-time-electronic-evaluation-scope.md) | Electronic eligibility evaluation at submission applies to Medicaid only; SNAP has the binary expedited flag; other programs get neither |
| 5 | [All-determined tracking](decisions/eligibility-0005-all-determined-tracking.md) | Eligibility tracks Decision terminal states internally and fires one all-determined event when the last resolves |
| 6 | [Conditions for automatic Decision resolution](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) | Automatic Decision resolution applies to Medicaid only when all electronic checks at submission return conclusive results |
| 7 | [Determination REST query surface](decisions/eligibility-0007-determination-rest-query-surface.md) | Determination and Decision are exposed as queryable REST resources; Eligibility is the authoritative record |
| 8 | [Eligibility trust boundary with Intake](decisions/eligibility-0008-eligibility-trust-boundary-with-intake.md) | Eligibility trusts Intake's ready-for-determination signal and does not independently verify application completeness |
| 9 | [Data exchange service call ownership](decisions/eligibility-0009-data-exchange-service-call-ownership.md) | Intake calls verification-oriented services; Eligibility calls determination-oriented services |
| 10 | [Notice of Action trigger](decisions/eligibility-0010-notice-of-action-trigger.md) | NOA triggered at `intake.application.closed` — fires after all post-determination steps including supervisor approval |
| 11 | [Eligibility rules engine scope](decisions/eligibility-0011-eligibility-rules-engine-scope.md) | Rules contracts provide a baseline authoring format states customize; adapter-layer evaluation remains available for states with existing rules engines |
| 12 | [Who creates Determination and Decision records](decisions/eligibility-0012-who-creates-determination-and-decision-records.md) | Intake creates both at submission; Eligibility owns and evaluates them |
| 13 | [Application data snapshot](decisions/eligibility-0013-application-data-snapshot.md) | Determination and Decision carry a point-in-time snapshot of application data populated by Intake at creation, refreshed at each evaluate call |
| 14 | [Evaluation trigger alignment](decisions/eligibility-0014-evaluation-trigger-alignment.md) | Each submission-time evaluation fires on the event that guarantees its required data exists |
| 15 | [Evaluation runs and history](decisions/eligibility-0015-evaluation-runs-and-history.md) | Evaluate endpoints support trial and official runs; platform entity lifecycle events provide the audit history |

---

## Customization

### Baseline constraints

| Element | Reason | Decision |
|---|---|---|
| `Decision.path` field | Federal audit and CMS reporting requirement: ex parte determinations must be distinguishable from caseworker-reviewed determinations | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |
| `Decision.denialReasonCode` | Required for the Notice of Action and the appeals record; removal would prevent the agency from meeting the written notice requirement (7 CFR § 273.2(h), 42 CFR § 435.917) | [Decision 2](decisions/eligibility-0002-determination-entity-model.md) |
| Medicaid auto-determination | Required by the ex parte rule — states must attempt RTE before involving a caseworker (42 CFR § 435.911) | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |
| SNAP manual path | A caseworker interview is required before a SNAP determination; auto-determination for SNAP is not permitted under federal law (7 CFR § 273.2(e)) | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |

### Determination and Decision entity fields

States may add fields to Determination and Decision to track state-specific data — for example, additional denial reason detail, program-specific flags, or audit annotations. Fields listed in [Baseline constraints](#baseline-constraints) may not be removed or renamed. All other baseline fields may be renamed to match state terminology via overlay.

### Decision revision and correction

The baseline treats terminal Decision states (`approved`, `denied`, `ineligible`) as final — once set, no further evaluation occurs. This is the correct default for the standard processing path.

States that need caseworkers to correct terminal Decisions — for example, overriding an ex parte auto-determination that was incorrectly resolved before caseworker review — can implement a revision path at the adapter layer: a mechanism to return a Decision to `pending` and re-evaluate it via the standard evaluate path (see [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md)). Two constraints apply: (1) `Decision.path` must be updated to `manual` when a caseworker overrides an auto-determined result, to preserve the regulatory distinction between ex parte and caseworker-reviewed determinations required for CMS reporting; (2) entity lifecycle events on the relevant Decision and Determination provide the before-and-after audit trail for any oversight or appeals review.

### Submission-time electronic evaluation for non-Medicaid programs

The baseline runs electronic eligibility checks at submission only for Medicaid, where the federal ex parte rule requires it. States that want submission-time evaluation for SNAP, TANF, or other programs can overlay a rules configuration that queries additional data sources at submission and either resolves Decisions immediately or leaves them pending based on results. For determination-oriented checks — those that evaluate program eligibility criteria directly — results are stored in `Decision.electronicChecks`, which is structurally present on all Decisions; no schema change is required for that path. Verification-oriented checks at submission (producing evidence against a document requirement) remain Intake's responsibility per [Decision 9](decisions/eligibility-0009-data-exchange-service-call-ownership.md). See [Decision 4](decisions/eligibility-0004-submission-time-electronic-evaluation-scope.md) for why the baseline does not include this.

## Out of scope

| Capability | Domain | Notes |
|---|---|---|
| Benefit amount calculation | Benefits & Payments | Eligibility determines approved/denied; calculating the benefit amount (grant, allotment, benefit level) is a downstream function after determination |
| Ongoing redetermination (renewals, recertification) | Case Management | Triggered by an existing case nearing its review date, not by a new application submission; belongs in Case Management |
| Appeals and fair hearings | Appeals & Hearings | Review of adverse determination decisions; separate domain not yet designed |
| Application data collection and verification | Intake | Eligibility receives structured, verified data from Intake — it does not collect or verify it |
| Evidence tracking (documents linked to specific criteria) | Intake | Evidence collection and linkage to verification items is owned by Intake; Eligibility reads the completed record |
| Notice of Action generation | Communications | Eligibility supplies the determination result; the notice itself is assembled and sent by Communications |

## Capability coverage

### Determination

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Per-person per-program determinations | All major government benefits platforms (IBM Cúram, Salesforce Government Cloud, Pega) produce eligibility outcomes per member per program; required by 7 CFR § 273.2(h) and 42 CFR § 435.917, which mandate distinct written notices per person per program | **Planned** — see #275 |
| Medicaid RTE / ex parte auto-determination | Required by 42 CFR § 435.911 | **Planned** — see #275 |
| Expedited SNAP screening | Required by 7 CFR § 273.2(i) | **Planned** — see #275 |
| Denial reason codes | Required for NOA and appeals (7 CFR § 273.2(h), 42 CFR § 435.917) | **Planned** — see #275 |
| Determination path tracking (auto vs. manual) | Required for CMS reporting; distinguishes ex parte from caseworker-reviewed determinations | **Planned** — see #275 |
| Queryable Determination and Decision REST API | Required for audit, appeals, and federal reporting; avoids distributed state duplication across consumers | **Planned** — see [Decision 7](decisions/eligibility-0007-determination-rest-query-surface.md) and #275 |

### Submission-time evaluation

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Medicaid electronic evaluation at submission (ex parte) | Required by 42 CFR § 435.911 — electronic checks must be attempted before involving a caseworker | **Planned** — see #275 |
| Submission-time evaluation for SNAP and TANF | No federal mandate for these programs | **Not in scope** — state overlay option; see [Submission-time electronic evaluation for non-Medicaid programs](#submission-time-electronic-evaluation-for-non-medicaid-programs) |

### Rules engine

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Configurable program eligibility rules | Standard in government benefits platforms | **Planned** — rules contracts provide a baseline authoring format that states customize via overlay; states with existing rules engines can still implement evaluation at the adapter layer. See [Decision 11](decisions/eligibility-0011-eligibility-rules-engine-scope.md) |
| Categorical eligibility (SSI linkage, TANF-linked categorical SNAP) | Regulatory option for SNAP (7 CFR § 273.2(j)) | **Planned** — expressible as facts in a rules contract. See [Decision 11](decisions/eligibility-0011-eligibility-rules-engine-scope.md) |
| Mixed-program household handling | Required by multi-program application support | **Planned** — covered by the per-person per-program Decision model |

## References

- **Regulatory:** 7 CFR § 273.2 (SNAP processing timelines and expedited screening), 42 CFR § 435.912 (Medicaid processing timelines), 42 CFR § 435.911 (Medicaid ex parte / real-time eligibility), 42 CFR § 435.916 (Medicaid renewal and ex parte redetermination), 42 CFR § 435.940–965 (Medicaid electronic verification)
- **Standards:** CloudEvents spec, MITA 3.0 eligibility framework
- **Related docs:** [Intake Domain](intake-architecture.md), [Data Exchange Domain](data-exchange-architecture.md), [Workflow Domain](workflow-architecture.md)
