---
description: "Deciding whether each household member qualifies for each program they applied for."
---

# Eligibility Domain

The Eligibility domain covers the process of determining whether a household and its members qualify for benefits — from the moment an application is submitted through the final per-person, per-program Decision. Regulatory context references 7 CFR § 273.2 (SNAP) and 42 CFR Part 435 (Medicaid/MAGI — Modified Adjusted Gross Income, the income rules for most Medicaid eligibility); TANF's eligibility rules are largely set by each state.

## Overview

The Eligibility domain determines whether each member of a household qualifies for each program they applied for. It evaluates applications at submission and again when caseworker review is complete, calls a state-provided [adapter](../../blueprint-core/docs/concepts/adapters.md) — a component outside the contracts that answers the calls they define — that applies program-specific eligibility rules, and publishes outcomes — expedited flags and Decisions — as events for downstream domains to act on. The domain does not collect application data, manage cases, or issue benefits; Intake collects application data and Case Management manages cases. Issuing benefits is planned for a benefits domain that doesn't exist yet.

The primary object the domain manages is the **Determination** — a per-application record that tracks the outcome of evaluating each eligible household member for each program applied for. A Determination contains one **Decision** per person-program combination; together, the Decisions represent the complete eligibility picture for the household.

Eligibility creates the Determination when an application is submitted (`intake.application.submitted`). Intake then creates the Decisions, one per member per program in the member's `programsAppliedFor`, when it receives `eligibility.determination.created` — Intake holds who applies for what. Eligibility owns both records and evaluates them, in its [state machine](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md). See [Decision 16](decisions/eligibility-0016-eligibility-creates-the-determination-intake-creates-the-decisions.md).

## What happens during eligibility determination

Eligibility evaluates in response to two triggers: application submission and caseworker review completion. When the Decisions are created, it runs expedited screening for SNAP and, for Medicaid, electronic eligibility checks against federal data sources. For any Decisions that can be reached from that data alone, it is meant to record them right away (not built yet: see step 2 below). The remaining Decisions are evaluated when caseworker review is signaled as complete. When all Decisions are resolved, the Determination is complete.

1. When a SNAP Decision is created, Eligibility calls the adapter's expedited screening (`evaluateExpeditedScreening`) to evaluate whether the household meets the criteria for expedited SNAP processing — specifically, whether the household's combined income and resources are low enough to require a 7-day determination rather than the standard 30-day timeline. (7 CFR § 273.2(i)) When it does, the Determination's `flag-expedited` action records it. This is a household-level result recorded on the Determination, not on any individual Decision. This evaluation uses only the information the household provided at submission; no additional verification or electronic data checks are required.

2. When a Medicaid Decision is created, Eligibility asks data exchange to query federal data sources for that member — IRS records for MAGI income (`fdsh_fti`), federal hub data for existing Medicare coverage (`fdsh_medicare`), and current employer-reported wages (`fdsh_vci`). (42 CFR §§ 435.948, 435.949) `fdsh_vci` has no entry in data exchange's service catalog, `data-exchange-config.yaml`, yet. When the last of those calls completes, it is to call the adapter's Medicaid ex parte evaluation (`evaluateMedicaidExParte`). Not built yet: that step reads the Decision's id from `data.decisionId`, but `data-exchange.call.completed` carries it at `data.metadata.eligibility.decisionId`, so the evaluation isn't called. When those checks return enough data to assess eligibility, and it is reasonably compatible with what the applicant reported, Medicaid rules call for a determination from that data without asking the applicant for more (42 CFR §§ 435.911, 435.952(b)–(c)). This doc calls that the ex parte path, after the term for renewing coverage from data the agency already has (42 CFR § 435.916(a)(2)). Eligibility is meant to record that Medicaid Decision without caseworker involvement: `approved` if the member meets program criteria, `denied` if not. When checks return insufficient data — unavailable, timed out, or conflicting — the Decision remains `pending` for caseworker review. The results of each electronic check are to be recorded on the Decision (`electronicChecks`) regardless of outcome, both for the case record, which must include information obtained electronically to support a determination (42 CFR § 431.17(b)(1)(iii)), and to inform caseworker review. Not built yet: nothing populates `electronicChecks`. This step applies only to Medicaid; SNAP requires an interview at initial certification before any Decision is recorded. (7 CFR § 273.2(e)(1))

3. For any Decisions that cannot be reached at submission, Eligibility waits for a signal that the application is ready for determination. That signal is the caseworker's declaration that review is complete — Eligibility trusts it without checking verification status, and nothing else checks it either. Upon receiving it (`intake.application.review_completed`), Eligibility calls the adapter's final determination (`evaluateDetermination`) for each Decision still `pending`. See [Decision 8](decisions/eligibility-0008-eligibility-trust-boundary-with-intake.md).

4. Each Decision is resolved through its `approve`, `deny` or `mark-ineligible` action. When no Decision in the Determination is still `pending`, Eligibility completes the Determination and sends `eligibility.determination.completed`.

Not built yet:
- Acting on the adapter's answers. The state machine doesn't read what an adapter call returns, and an adapter can't call back in, so nothing calls `flag-expedited`, `approve`, `deny` or `mark-ineligible` from an evaluation.
- Sending the adapter what it needs. Eligibility sends only ids (`decisionId`, `determinationId`, `applicationId`, and for final determination the `program`), while the adapter's requests require household or member data, electronic check results, or a `verificationSummary`.

## Regulatory requirements

### Processing clocks

Eligibility determinations must be completed within the regulatory deadlines that start at application filing — not when a caseworker picks up the application or when all documents are received.

| Program | Deadline | Citation | Notes |
|---|---|---|---|
| SNAP standard | 30 calendar days | 7 CFR § 273.2(g)(1) | From application receipt date |
| SNAP expedited | 7 calendar days | 7 CFR § 273.2(i)(3) | For households meeting expedited criteria |
| Medicaid standard | 45 calendar days | 42 CFR § 435.912(c)(3) | From application receipt date |
| Medicaid disability | 90 calendar days | 42 CFR § 435.912(c)(3) | When the applicant applies on the basis of disability |
| TANF | State-defined | — | No federal deadline |

### Medicaid ex parte rule

Medicaid rules require the agency to determine eligibility from the information it can get electronically when that information is reasonably compatible with what the applicant reported, and not to ask the applicant for more unless the information can't be obtained electronically or isn't reasonably compatible. (42 CFR §§ 435.911, 435.952(b)–(c)) "Ex parte," acting on data the agency already has without asking the person, is the term for the same approach at renewal (42 CFR § 435.916(a)(2)); this doc uses it for application-time determinations too. The blueprint resolves such Decisions without a caseworker; the regulations don't require that part, only that the applicant not be asked for what the data already answers.

This rule applies only to Medicaid. It governs the determination step; related rules (42 CFR §§ 435.940–435.965) govern the electronic verification step in Intake.

### SNAP expedited screening

Federal rules require the agency to identify households that qualify for expedited (7-day) processing when they apply. (7 CFR § 273.2(i)(2)) This screening uses only submitted income and resource data. For households that qualify, the applicant's identity must still be verified before benefits are issued (7 CFR § 273.2(i)(4)(i)(A)); other verification can be postponed (7 CFR § 273.2(i)(4)). The only submission-time evaluation for SNAP is this binary expedited flag; there is no equivalent electronic determination step for SNAP at submission.

Expedited criteria: households with gross monthly income below $150 and liquid resources at or below $100; migrant or seasonal farm workers with resources at or below $100; households whose combined income and resources fall below the monthly rent or mortgage and utility costs.

## Entity model

### Determination

The root entity tracking the eligibility outcome for one application. Created when the application is submitted and stays open until all person-program combinations are resolved. Its `complete` action runs when the last of its Decisions is resolved.

Key fields:
- `applicationId` — links the Determination to its application
- `status` — overall resolution state: `in_progress` | `completed` | `withdrawn`
- `expeditedFlagged` — whether the household qualifies for expedited SNAP processing, as determined by SNAP expedited screening; false when created, set by `flag-expedited`. This is a household-level result — it evaluates the household's combined income and resources, not individual members — which is why it sits on the Determination rather than on any individual Decision. When true, Intake stores a copy on the Application for caseworker-facing display. See [Decision 3](decisions/eligibility-0003-ownership-of-expedited-screening.md).

Not built yet: `householdSnapshot` — point-in-time copy of household-level application data (household composition, shelter costs, utilities, migrant/seasonal worker status, housing type) assembled by Intake when this record is created. Provides the data needed for expedited SNAP screening and household-level program evaluations without a live cross-domain query. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

See [Decision 2](decisions/eligibility-0002-determination-entity-model.md), [Decision 16](decisions/eligibility-0016-eligibility-creates-the-determination-intake-creates-the-decisions.md), [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

### Decision

A per-person, per-program outcome within a Determination. Intake creates one Decision for each combination of household member and program applied for when the Determination is created; each is resolved independently as the adapter evaluates it.

A two-level model (Determination → Decision) is used because eligibility criteria, processing paths, timelines, and denial reasons differ by person and by program.

Key fields:
- `determinationId`, `applicationId`, `memberId`, `program` — links the Decision to its Determination, its application, the specific household member, and the program (e.g., `snap`, `medicaid`, `tanf`)
- `status` — current evaluation state: `pending` (not yet evaluated or electronic checks were inconclusive) | `approved` (member meets program criteria) | `denied` (evaluated; did not meet eligibility criteria — has appeal rights) | `ineligible` (categorically excluded before eligibility criteria apply, e.g., citizenship status for SNAP, age for TANF). `approved`, `denied`, and `ineligible` are terminal — no further evaluation occurs once a Decision reaches one of these states. `pending` is the only non-terminal state.
- `path` — which evaluation path reached this decision: `auto` (ex parte, no caseworker) or `manual` (caseworker review completed). Lets audits and reports tell determinations made from electronic data apart from caseworker-reviewed ones.
- `decidedAt` — when the decision was finalized; used to verify regulatory deadline compliance
- `denialReasonCode` — coded value required when status is `denied` or `ineligible`; used to generate the Notice of Action (NOA) and establish the basis for any appeal. Codes are program-specific and defined at implementation from federal reporting code sets (FNS for SNAP, CMS for Medicaid).
- `electronicChecks` — records of the electronic data calls made for this Decision (service queried, result received, timestamp); meant for Medicaid Decisions where ex parte evaluation was attempted. Keeps the electronically obtained information the case record must hold (42 CFR § 431.17(b)(1)(iii)) and supports caseworker review of why a Decision was auto-resolved or left pending. Not built yet: nothing writes it.

Not built yet:
- `memberSnapshot` — point-in-time copy of this member's application data (demographics, income, expenses, assets, employment, health coverage) assembled by Intake when this record is created. Decision links back to its Determination for household-level data when the adapter needs it. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).
- `verificationSummary` on the Decision — verification obligation statuses for this member and program; populated by Intake at record creation and refreshed from current Intake data at each evaluate call. The adapter's final determination request has a `verificationSummary`, but nothing fills it. See [Decision 13](decisions/eligibility-0013-application-data-snapshot.md), [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md).

See [Decision 2](decisions/eligibility-0002-determination-entity-model.md), [Decision 4](decisions/eligibility-0004-submission-time-electronic-evaluation-scope.md), [Decision 16](decisions/eligibility-0016-eligibility-creates-the-determination-intake-creates-the-decisions.md), [Decision 13](decisions/eligibility-0013-application-data-snapshot.md).

## Determination lifecycle

### States

| State | Description |
|---|---|
| `in_progress` | Created at submission; eligibility evaluation underway — screening and electronic checks as Decisions are created, then final determination after caseworker review |
| `completed` | All person-program Decisions resolved |
| `withdrawn` | Application withdrawn before all Decisions resolved; pending Decisions are moot |

### Key transitions

- **Application submitted → `in_progress`** — Eligibility creates the Determination when it receives `intake.application.submitted`; Intake creates one Decision per member per applied-for program when it receives `eligibility.determination.created`. Expedited SNAP screening begins on each SNAP Decision's creation; Medicaid electronic checks begin on each Medicaid Decision's creation. See [Decision 1](decisions/eligibility-0001-eligibility-trigger-at-submission.md), [Decision 16](decisions/eligibility-0016-eligibility-creates-the-determination-intake-creates-the-decisions.md), [Decision 14](decisions/eligibility-0014-evaluation-trigger-alignment.md).
- **`flag-expedited`** (system only, no state change) — sets `expeditedFlagged` and emits `eligibility.determination.expedited`
- **Caseworker review completed → final determination** — when Intake signals that review is complete, Eligibility calls the adapter for each Decision still `pending`
- **`complete`**: `in_progress` → `completed` (system only) — when the last pending Decision reaches a terminal state, the Determination moves to `completed` and `eligibility.determination.completed` is sent. See [Decision 5](decisions/eligibility-0005-all-determined-tracking.md).
- **`withdraw`**: `in_progress` → `withdrawn` (system only) — when Intake signals that the application has been withdrawn, the Determination moves to `withdrawn` regardless of how many Decisions are still pending; any already-resolved Decisions remain as the audit record.

A Decision moves from `pending` to `approved` (`approve`), `denied` (`deny`) or `ineligible` (`mark-ineligible`). All three are system only, record `decidedAt` and `path`, and emit `eligibility.decision.completed`; `deny` and `mark-ineligible` also record `denialReasonCode`.

Not built yet: caseworker-initiated evaluation. A caseworker could trigger the rules engine at any point during review, either against all pending Decisions for a Determination (`POST /determinations/{determinationId}/evaluate`) or against a single Decision (`POST /determinations/{determinationId}/decisions/{decisionId}/evaluate`). Trial runs would return projected outcomes without updating Decision status or firing downstream events; official runs would do both. Snapshots would be refreshed from current Intake data before each run. See [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md).

## SLA and deadline management

Regulatory processing deadlines apply to the application as a whole — they run from the date of filing and govern how quickly the agency must complete the full process, not just the eligibility evaluation step. SLA definition, tracking, breach alerts, and escalation are owned by the Workflow domain. Eligibility's role is to say when the expedited track applies: it fires the expedited flag event, and Workflow sets `isExpedited` on the intake review task, which raises its priority. The task's SLA types don't change: they're fixed when the task is created.

| Regulatory deadline | Starts when | Deadline | Citation |
|---|---|---|---|
| Standard SNAP | Application filed | 30 calendar days | 7 CFR § 273.2(g)(1) |
| Expedited SNAP | Application filed | 7 calendar days | 7 CFR § 273.2(i)(3) |
| Standard Medicaid | Application filed | 45 calendar days | 42 CFR § 435.912(c)(3) |
| Disability Medicaid | Application filed | 90 calendar days | 42 CFR § 435.912(c)(3) |

## Domain events

### Event types

The Eligibility domain emits six events. Two are sent when a Determination or Decision is created. One fires when a Determination is flagged expedited. One fires each time a Decision reaches a terminal state, which is meant to include Medicaid Decisions resolved automatically from electronic data once that path is built. One fires when all Decisions in a Determination are resolved, and one when a Determination is withdrawn. All events follow the platform's [CloudEvents](https://cloudevents.io/) format.

### Event catalog

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `eligibility.determination.created` | Intake needs to know the Determination exists to create its Decisions | Eligibility creating the Determination; the public API has no create operation | Intake (create one Decision per member per program) |
| `eligibility.determination.expedited` | SNAP requires expedited households to be identified when they apply and served within 7 days (7 CFR § 273.2(i)), so the application must be prioritized | `flag-expedited`, when expedited screening finds the household meets the criteria | Intake (sets `isExpedited` on the application), Workflow (sets `isExpedited` on the review task, raising its priority) |
| `eligibility.decision.created` | Screening and electronic checks start per Decision | `POST /determinations/{determinationId}/decisions` | Eligibility (SNAP: expedited screening; Medicaid: data exchange calls) |
| `eligibility.decision.completed` | Intake must record each decision outcome per-person per-program as it resolves; this event may fire multiple times. It is also meant to fire for Medicaid Decisions resolved automatically from electronic data, once that path is built. Carries `determinationId`, `memberId`, `program`, `status`, `path` and, when denied or ineligible, `denialReasonCode` | A Decision transitions to a terminal state (`approved`, `denied`, `ineligible`) | Intake (append to the member's `programDeterminations`), Eligibility (complete the Determination when none is still pending) |
| `eligibility.determination.completed` | Intake requires a single signal that the application is fully determined before closing it. See [Decision 5](decisions/eligibility-0005-all-determined-tracking.md). | `complete`, when all Decisions in a Determination reach a terminal state | Intake (close the application; routing it for supervisor approval instead is a placeholder condition that's false unless a state's overlay enables it) |
| `eligibility.determination.withdrawn` | Records that the Determination was closed because its application was withdrawn | `withdraw` | — |

The expedited, completed and withdrawn events take the application's id as their subject.

Eligibility also subscribes to events from other domains:

| Event | Action |
|---|---|
| `intake.application.submitted` | Create the Determination |
| `intake.application.review_completed` | Call the adapter's final determination for each pending Decision |
| `intake.application.withdrawn` | Withdraw the Determination; any already-resolved Decisions remain as the audit record |
| `data-exchange.call.completed` | Call the adapter's Medicaid ex parte evaluation once no service call for the Decision is still pending |

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `eligibility-openapi.yaml` — Determinations and their Decisions |
| Adapter spec | `eligibility-adapter-openapi.yaml` — expedited screening, Medicaid ex parte and final determination, answered by the state's adapter |
| State machine | `eligibility-state-machine.yaml` |
| Schemas | `eligibility-schema.yaml` — Decision status and path, shared by the domain and the adapter |
| Events | `eligibility-asyncapi.yaml` — `eligibility.determination.created` |

Not built yet: a rules file, `eligibility-rules.yaml`, as a baseline states customize via overlay. Evaluation is the adapter's.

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
| 11 | [Eligibility rules engine scope](decisions/eligibility-0011-eligibility-rules-engine-scope.md) | Rules contracts provide a baseline authoring format states customize; adapter-layer evaluation remains available for states with existing rules engines. Not built yet: rules contracts for eligibility. |
| 12 | [Who creates Determination and Decision records](decisions/eligibility-0012-who-creates-determination-and-decision-records.md) | Intake creates both at submission; Eligibility owns and evaluates them. Superseded by Decision 16. |
| 13 | [Application data snapshot](decisions/eligibility-0013-application-data-snapshot.md) | Determination and Decision carry a point-in-time snapshot of application data populated by Intake at creation, refreshed at each evaluate call. Not built yet. |
| 14 | [Evaluation trigger alignment](decisions/eligibility-0014-evaluation-trigger-alignment.md) | Each submission-time evaluation fires on the event that guarantees its required data exists |
| 15 | [Evaluation runs and history](decisions/eligibility-0015-evaluation-runs-and-history.md) | Evaluate endpoints support trial and official runs; platform entity lifecycle events provide the audit history. Not built yet: the evaluate endpoints. |
| 16 | [Eligibility creates the Determination, Intake creates the Decisions](decisions/eligibility-0016-eligibility-creates-the-determination-intake-creates-the-decisions.md) | Eligibility creates the Determination on `intake.application.submitted`; Intake creates the Decisions on `eligibility.determination.created` |

---

## Customization

### Baseline constraints

| Element | Reason | Decision |
|---|---|---|
| `Decision.path` field | Federal audit and CMS reporting requirement: ex parte determinations must be distinguishable from caseworker-reviewed determinations | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |
| `Decision.denialReasonCode` | Required for the Notice of Action and the appeals record; removal would prevent the agency from meeting the written notice requirement (7 CFR § 273.10(g)(1)(ii), 42 CFR § 435.917) | [Decision 2](decisions/eligibility-0002-determination-entity-model.md) |
| Medicaid auto-determination | Medicaid rules require determining eligibility from electronic data when it's reasonably compatible, without asking the applicant for more (42 CFR §§ 435.911, 435.952); resolving those Decisions without a caseworker is the blueprint's choice | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |
| SNAP manual path | An interview is required at initial certification (7 CFR § 273.2(e)(1)), so a SNAP Decision isn't reached from electronic data alone | [Decision 6](decisions/eligibility-0006-conditions-for-automatic-decision-resolution.md) |

### Determination and Decision entity fields

States may add fields to Determination and Decision to track state-specific data — for example, additional denial reason detail, program-specific flags, or audit annotations. Fields listed in [Baseline constraints](#baseline-constraints) may not be removed or renamed. Other baseline fields may be renamed to match state terminology via [overlay](../../blueprint-core/docs/guides/overlay-guide.md#rename-properties), except fields the state machine or other domains' handlers read, such as `status`, `applicationId`, `determinationId`, `memberId` and `program`, unless the overlay changes those too.

### Decision revision and correction

The baseline treats terminal Decision states (`approved`, `denied`, `ineligible`) as final — once set, no further evaluation occurs. This is the correct default for the standard processing path.

States that need caseworkers to correct terminal Decisions — for example, overriding an ex parte auto-determination that was incorrectly resolved before caseworker review — can add a revision path with a state machine overlay: an action that returns a Decision to `pending` and re-evaluates it via the planned evaluate path (see [Decision 15](decisions/eligibility-0015-evaluation-runs-and-history.md)). Two constraints apply: (1) `Decision.path` must be updated to `manual` when a caseworker overrides an auto-determined result, to preserve the regulatory distinction between ex parte and caseworker-reviewed determinations required for CMS reporting; (2) entity lifecycle events on the relevant Decision and Determination provide the before-and-after audit trail for any oversight or appeals review.

### Submission-time electronic evaluation for non-Medicaid programs

The baseline runs electronic eligibility checks at submission only for Medicaid, where the federal ex parte rule requires it. States that want submission-time evaluation for SNAP, TANF, or other programs can overlay the state machine to query additional data sources at submission and either resolve Decisions immediately or leave them pending based on results. For determination-oriented checks — those that evaluate program eligibility criteria directly — results are stored in `Decision.electronicChecks`, which every Decision already has; no schema change is required for that path. Verification-oriented checks at submission (producing evidence against a document requirement) remain Intake's responsibility per [Decision 9](decisions/eligibility-0009-data-exchange-service-call-ownership.md). See [Decision 4](decisions/eligibility-0004-submission-time-electronic-evaluation-scope.md) for why the baseline does not include this.

## Out of scope

| Capability | Domain | Notes |
|---|---|---|
| Benefit amount calculation | Benefits & Payments | Eligibility determines approved/denied; calculating the benefit amount (grant, allotment, benefit level) is a downstream function after determination |
| Ongoing redetermination (renewals, recertification) | Case Management | Triggered by an existing case nearing its review date, not by a new application submission; belongs in Case Management |
| Appeals and fair hearings | Appeals & Hearings | Review of adverse determination decisions; separate domain not yet designed |
| Application data collection and verification | Intake | Eligibility receives structured, verified data from Intake — it does not collect or verify it |
| Evidence tracking (documents linked to specific criteria) | Intake | Evidence collection and linkage to verification items is owned by Intake; Eligibility reads the completed record |
| Notice of Action generation | Communication | Eligibility supplies the determination result; the notice itself is to be assembled and sent by Communication. Not built yet: Communication has no state machine. |

## Capability coverage

### Determination

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Per-person per-program determinations | All major government benefits platforms (IBM Cúram, Salesforce Government Cloud, Pega) produce eligibility outcomes per member per program; Medicaid requires written notice of each decision affecting an applicant's eligibility (42 CFR § 435.917(a)); SNAP's notices go to the household (7 CFR § 273.10(g)(1)) | **Built** — one Decision per member per program |
| Medicaid real-time eligibility (RTE) / ex parte auto-determination | Determination from electronic data is required by 42 CFR §§ 435.911, 435.952; resolving it without a caseworker is the blueprint's choice | **Partly built** — the data exchange calls are made; the ex parte evaluation isn't called, and its answer wouldn't be acted on |
| Expedited SNAP screening | Required by 7 CFR § 273.2(i) | **Partly built** — the adapter is called on SNAP Decision creation; its answer isn't acted on |
| Denial reason codes | Required for the Notice of Action (NOA) and appeals (7 CFR § 273.10(g)(1)(ii), 42 CFR § 435.917) | **Built** — `denialReasonCode` |
| Determination path tracking (auto vs. manual) | Required for CMS reporting; distinguishes ex parte from caseworker-reviewed determinations | **Built** — `path` |
| Queryable Determination and Decision REST API | Required for audit, appeals, and federal reporting; avoids distributed state duplication across consumers | **Built** — `/determinations` and `/determinations/{determinationId}/decisions`; see [Decision 7](decisions/eligibility-0007-determination-rest-query-surface.md) |

### Submission-time evaluation

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Medicaid electronic evaluation at submission (ex parte) | Electronic data must be used before asking the applicant for more (42 CFR §§ 435.911, 435.952) | **Partly built** — see Medicaid RTE above |
| Submission-time evaluation for SNAP and TANF | No federal mandate for these programs | **Not in scope** — state overlay option; see [Submission-time electronic evaluation for non-Medicaid programs](#submission-time-electronic-evaluation-for-non-medicaid-programs) |

### Rules engine

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Configurable program eligibility rules | Standard in government benefits platforms | **Not built yet** — [rules contracts](../../blueprint-core/docs/concepts/rules-contracts.md) would provide a baseline authoring format that states customize via overlay; states with existing rules engines can still implement evaluation at the adapter layer. See [Decision 11](decisions/eligibility-0011-eligibility-rules-engine-scope.md) |
| Categorical eligibility (SSI linkage, TANF-linked categorical SNAP) | Regulatory option for SNAP (7 CFR § 273.2(j)) | **Not built yet** — expressible as facts in a rules contract. See [Decision 11](decisions/eligibility-0011-eligibility-rules-engine-scope.md) |
| Mixed-program household handling | Required by multi-program application support | **Partly built** — the per-person per-program Decision model holds it; the program-specific groupings (SNAP household, Medicaid tax unit) aren't built |

## References

- **Regulatory:** 7 CFR § 273.2 (SNAP processing timelines and expedited screening), 42 CFR § 435.912 (Medicaid processing timelines), 42 CFR § 435.911 (Medicaid determination of eligibility), 42 CFR § 435.952 (use of electronic information), 42 CFR § 435.916 (Medicaid renewal), 42 CFR § 431.17 (Medicaid case records), 42 CFR § 435.940–965 (Medicaid electronic verification)
- **Standards:** [CloudEvents](https://cloudevents.io/) spec, MITA 3.0 eligibility framework (the Medicaid Information Technology Architecture, CMS's reference for state Medicaid systems)
- **Related docs:** [Intake Domain](intake-architecture.md), [Data Exchange Domain](data-exchange-architecture.md), [Workflow Domain](workflow-architecture.md)
