---
description: "Calls to outside agencies and data sources, such as the IRS, SSA and USCIS SAVE."
---

# Data Exchange Domain

The Data Exchange domain defines the contract surface for all interactions between the blueprint and external agencies and data sources — IRS, SSA, USCIS SAVE, state wage databases, and others. Vendor comparisons draw on IBM Cúram, ServiceNow, Salesforce Government Cloud, and MITA 3.0 (the Medicaid Information Technology Architecture, CMS's reference framework for state Medicaid systems). Regulatory context references 7 CFR § 272.8 and 42 CFR § 435.940–965.

## Overview

The Data Exchange domain acts as a facade for all external service interactions: one front door that other domains call, which in turn calls the outside services. Calling domains — Intake and Eligibility today — submit service calls from their state machines when a relevant event occurs. Data Exchange records the call, and the result comes back as an event that calling domains subscribe to in order to resume. It owns the catalog of available external services and the record of every external call made. It does not own the policy decisions that determine whether external data is needed, when to request it, or what to do with the result — those stay in the calling domain.

**What is built:** the service catalog (`GET /services`), submitting and reading service calls (`/service-calls`), metadata on a call (`PUT`/`DELETE /service-calls/{serviceCallId}/metadata/{domain}`), the result payload schemas adapters return, and the calling domains' handling of `data-exchange.call.completed`.

**Not built yet:** the call lifecycle. There is no state machine on ExternalServiceCall, so nothing in the contracts moves a call out of `pending`, and the four `data-exchange.call.*` channels are placeholders that a state's adapter is expected to send. See [ExternalServiceCall lifecycle](#externalservicecall-lifecycle-planned).

### How the pattern works

Three actors collaborate on every external service call:

**Calling domain** (e.g., Intake) submits a service call (`POST /service-calls`) with:

- the service to run — `serviceId`, or `serviceType` instead (exactly one of the two)
- `requestingResourceId` and `requestingResourceType` (both required) — the ID of the record that triggered the call and what kind of record it is (`member` or `income`)
- optionally `callMode` — `sync` (the call waits for the external result) or `async` (the result arrives later as an event) — to override the service's default, and `data`, non-PII per-call context
- optionally `metadata` — context the calling domain needs to resume when the result arrives (e.g., which verification to update), keyed by domain name

The request carries no PII (personally identifiable information) — no Social Security number (SSN), name, or date of birth. The result does: `data-exchange.call.completed` carries the external service's answer in `serviceResult`, which can hold income, immigration status and other sensitive data.

**Adapter** (state-implemented code that calls the external service; see the framework's [adapter pattern](../../blueprint-core/docs/patterns/adapter.md)) uses `requestingResourceId` and `requestingResourceType` from the call to fetch the sensitive input fields it needs directly from the source domain using system credentials, then calls the external service. The adapter is the only actor that handles the PII sent to the external service; the result it returns reaches the calling domain through the event.

**ExternalService catalog** (`data-exchange-config.yaml`) declares each service's type, default call mode, and the programs it supports. States overlay this file to add their endpoint URLs. No credentials live here.

When the external service responds, a `data-exchange.call.completed` event carries the result and the metadata attached earlier, and the calling domain's state machine routes the result to the right record.

## What happens during a data exchange request

1. A caseworker or automated process determines that external data is needed — to verify income, confirm identity, check immigration status, or confirm no duplicate enrollment exists across programs or states. (7 CFR § 272.8, 42 CFR § 435.940)
2. The requesting process submits a call to the Data Exchange domain, identifying the service and the record to fetch input from. Automated flows trigger this submission based on prior events without direct caseworker action.
3. For synchronous requests, the Data Exchange domain calls the external source and returns the result before the requesting process continues.
4. For asynchronous requests, the Data Exchange domain acknowledges the submission and the calling process enters a waiting state. The call is routed to the external source.
5. When the external source responds, the call resolves and a result event is emitted. The calling process resumes based on the result.
6. Every call transition emits a domain event in the platform's [CloudEvents format](../../blueprint-core/docs/concepts/inter-domain-communication.md#cloudevents-envelope). These events are meant to serve as the record of each data match, which helps a state document the matching that federal rules require (7 CFR § 272.8 for SNAP, 42 CFR § 435.940–435.965 for Medicaid).

Steps 3–6 describe the planned call lifecycle; today only the submission and the `call.completed` result event are defined.

## Regulatory requirements

### Federal data exchange mandates

| Program | Requirement | Citation | Notes |
|---|---|---|---|
| SNAP | Income and Eligibility Verification System (IEVS) — agencies may request wage and benefit information from SSA, the IRS, state wage records and unemployment insurance | 7 CFR § 272.8 | — |
| Medicaid | Electronic verification of income, citizenship, and immigration status | 42 CFR § 435.940–965 | Commonly done through the federal data services hub |
| All programs | Computer Matching and Privacy Protection Act — data matching requires formal agreements | 5 U.S.C. § 552a | Agreement management is an operational state responsibility; out of scope for the blueprint contract layer |

### Standard data exchange sources

Federal data exchange services fall into two categories:

**CMS Federal Data Services Hub (FDSH)** — a CMS-operated routing layer that connects state eligibility systems to multiple federal data sources through a single interface. FDSH exposes discrete named services that can be called selectively; it is not a single bundled call. States configure which FDSH services to invoke based on the eligibility factor being verified. See [Decision 7](decisions/data-exchange-0007-service-type-model.md).

**Income and Eligibility Verification System (IEVS)** — a federal framework (7 CFR § 272.8, 45 CFR § 205.51) under which states query SSA, IRS, state wage records, and unemployment insurance; for SNAP, requesting them is the state's option (7 CFR § 272.8(a)(1)). IEVS is a regulatory framework, not a single service — the underlying systems are separate with distinct interfaces, response schemas, and query cycles. See [Decision 7](decisions/data-exchange-0007-service-type-model.md).

Other federal services: USCIS SAVE (immigration status), inter-state enrollment hubs (duplicate benefit checks), and SSA correctional facility data (incarceration status).

## Entity model

### ExternalService

The catalog of available external data sources. Each entry describes a type of external service the agency can call. Entries are defined at deployment time in `data-exchange-config.yaml` — not created via API at runtime; the API is read-only (`GET /services`, `GET /services/{serviceId}`). The blueprint defines entries for known federal services (IRS, SSA, USCIS SAVE, state wage databases); states overlay those entries with their endpoint configuration and add any state-specific services following the same schema.

Key fields:
- `id` — stable identifier
- `name` — human-readable name (e.g., "SSA Composite via FDSH")
- `serviceType` — the specific federal service interface this entry represents: `fdsh_ssa`, `fdsh_vlp`, `fdsh_fti`, `fdsh_medicare`, `fdsh_vci`, `ssa_ievs`, `irs_ievs`, `swica`, `uib`, `save`, `enrollment_check`, `incarceration_check`. See [Decision 7](decisions/data-exchange-0007-service-type-model.md) for the full service type reference.
- `defaultCallMode` — `sync` or `async`
- `programs` — which programs use this service (`snap`, `medicaid`, `chip`, `tanf`, `aca`); omitted in config when the service applies regardless of program
- `source` — whether the entry came from config; config-managed entries can't be deleted through the API

In config, an entry may also carry `endpoint` (connection parameters a state fills in) and `description`.

### ExternalServiceCall

The runtime resource tracking a single external service call from submission through resolution. Planned: it serves as the correlation handle adapters use when calling back with a result. No operation lets an adapter call back yet.

Key fields:
- `id`, `createdAt`, `updatedAt` — standard resource fields; `createdAt` is when the call was submitted, `updatedAt` when status last changed
- `serviceId` — which ExternalService was called
- `serviceType` — copied from the catalog entry at submission, so calls can be queried by type without a join
- `requestingResourceId` — the record that triggered the call (an ApplicationMember or Income in Intake); combined with `serviceId`, serves as the idempotency key, the pair that identifies a repeat of the same request. The contract says that if a `pending` call already exists for the pair, `POST /service-calls` returns it with 200 instead of creating another; the reference mock doesn't enforce this (see [Decision 8](decisions/data-exchange-0008-idempotency-via-requestingresourceid-serviceid.md))
- `requestingResourceType` — `member` or `income`; tells the adapter which kind of record `requestingResourceId` names
- `callMode` — `sync` or `async` for this specific call
- `status` — `pending`, `completed`, `failed` or `timed_out`
- `data` — optional object for non-PII per-call context fields (e.g., which FDSH sub-components to request); polymorphic on `serviceType`, meaning its shape depends on the service type. Per-service input schemas are planned ([Decision 15](decisions/data-exchange-0015-per-service-input-schemas.md)); today `data` accepts any object.
- `metadata` — context the calling domains attach, keyed by domain name, echoed back in result events

The request body carries no PII input payload (SSN, name, date of birth, etc.). Adapters retrieve sensitive fields from the source domain using `requestingResourceId` and `requestingResourceType`. See [Decision 13](decisions/data-exchange-0013-no-pii-in-request-payload.md).

All other call details — timestamps of individual transitions, result payload — are carried in the result events. The trace context propagated in CloudEvent headers links the call back to the originating request.

### Calling domains today

- **Intake** submits a call for each electronic Verification it creates, with `serviceId` from the catalog, the Verification's source record as `requestingResourceId`/`requestingResourceType`, and `metadata.intake.verificationId`. On `data-exchange.call.completed` it updates that Verification, and creates a document fallback when the result is inconclusive.
- **Eligibility** submits `fdsh_fti`, `fdsh_medicare` and `fdsh_vci` calls for a Medicaid Decision by `serviceType`, with `metadata.eligibility.decisionId`. On `data-exchange.call.completed` the Medicaid ex parte evaluation (deciding eligibility from data the agency already has, without asking the person) is meant to run once no call for that Decision is still `pending`.

  This is not working end to end. `data-exchange-config.yaml` has no `fdsh_vci` entry. The reference mock fills in a call's `serviceType`, `callMode` and `status` only when the request names a `serviceId`, so calls submitted by `serviceType` alone get none of them. Nothing moves a call out of `pending`. And the step looks up the Decision from `data.decisionId` on the event, which `call.completed` doesn't carry.

## ExternalServiceCall lifecycle (planned)

**Not built yet:** `status` is defined, but there is no state machine and no endpoint that changes it.

### States

| State | Description |
|---|---|
| `pending` | Call submitted, awaiting external source response |
| `completed` | External source responded successfully |
| `failed` | External source returned an error or rejection |
| `timed_out` | No response received within the configured window |

### Key transitions

- **submit → pending** — call is submitted to the external source (async mode)
- **complete → completed** — external source responded successfully
- **fail → failed** — external source returned an error
- **timeout → timed_out** — response window elapsed without a result

For sync calls, the call record would move directly to `completed` or `failed` within the same request, without sitting in `pending`.

## Domain events

Like every REST resource, ExternalServiceCall sends [lifecycle events](../../blueprint-core/docs/conventions/events.md#lifecycle-events), and the build generates `data-exchange.external_service_call.created` and `data-exchange.external_service_call.deleted`. The rest of this section is about the call result events.

All four call events take the service call ID as their `subject` and carry `serviceType`, `requestingResourceId` and `metadata` in `data`. Their channels in `data-exchange-asyncapi.yaml` are placeholders: a state's adapter is expected to send them, and they will be generated from the call's state machine once it exists.

| Event | Why it's needed | Extra data | Subscribers today |
|---|---|---|---|
| `data-exchange.call.submitted` | Calling domain needs confirmation the call is in flight before entering a waiting state | — | None |
| `data-exchange.call.completed` | Calling domain must resume its lifecycle when a result arrives | `result` (`conclusive`, `inconclusive`, `partial`), `serviceResult` | Intake, Eligibility |
| `data-exchange.call.failed` | Calling domain must handle failure — create a follow-up task, notify, or proceed without the data | `failureReason` (`connection_error`, `service_error`, `authentication_error`) | None |
| `data-exchange.call.timed_out` | Timeout must be treated differently from failure — may warrant retry or escalation | — | None |

`serviceResult` is polymorphic on `serviceType`; [`data-exchange-adapter-openapi.yaml`](../src/domains/data-exchange/data-exchange-adapter-openapi.yaml) holds a result schema per service type. Those schemas are stubs that states fill in from the federal specifications below.

## Out of scope

- **Policy decisions about when to call external services** — the rules that determine when a verification is needed live in the calling domain (Intake, Eligibility), not in Data Exchange. See [Decision 6](decisions/data-exchange-0006-calling-domains-own-subscription-logic.md).
- **Credential and secrets management infrastructure** — `data-exchange-config.yaml` holds connection parameters only; credentials are injected at deploy time by the state. See [Decision 9](decisions/data-exchange-0009-credentials-not-in-config.md).
- **Computer Matching Agreements** — the formal data sharing agreements required by 5 U.S.C. § 552a between agencies are an operational state responsibility, not a blueprint contract concern.
- **Retry orchestration** — whether and when to retry a failed call is a calling domain concern; Data Exchange surfaces failure classification (see [Decision 10](decisions/data-exchange-0010-failure-classification-via-failurereason.md)) but does not implement retry logic.
- **Result persistence beyond the event log** — the event log is the record of truth for call results; long-term storage and access control for result data are state infrastructure concerns.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Facade pattern](decisions/data-exchange-0001-facade-pattern.md) | Other domains call Data Exchange; Data Exchange calls external services |
| 2 | [Sync and async both supported](decisions/data-exchange-0002-sync-and-async-call-modes.md) | Call mode is per-call; the domain handles both |
| 3 | [External service catalog as domain-level config](decisions/data-exchange-0003-external-service-catalog-as-domain-level-config.md) | Blueprint defines federal service entries and schema in `data-exchange-config.yaml`; states overlay with their endpoint config and add state-specific services |
| 4 | [Workflow uses Data Exchange's ExternalService, not a VerificationSource](decisions/data-exchange-0004-verificationsource-superseded.md) | Workflow references Data Exchange's ExternalService/ExternalServiceCall; it has no VerificationSource of its own |
| 5 | [Events as audit trail; ExternalServiceCall for lifecycle](decisions/data-exchange-0005-events-as-audit-trail-externalservicecall-for-lifecycle.md) | CloudEvents log is the immutable audit record; ExternalServiceCall governs the call lifecycle and serves as the correlation handle |
| 6 | [Calling domains own subscription logic](decisions/data-exchange-0006-calling-domains-own-subscription-logic.md) | The rules that determine when to call an external service live in the calling domain, not in Data Exchange |
| 7 | [Service type model](decisions/data-exchange-0007-service-type-model.md) | Twelve discrete service types reflecting actual federal service interfaces; FDSH services prefixed `fdsh_`; IEVS sources as separate types |
| 8 | [Idempotency via requestingResourceId + serviceId](decisions/data-exchange-0008-idempotency-via-requestingresourceid-serviceid.md) | Duplicate submissions are detected by checking for an existing pending call on the same resource and service |
| 9 | [Credentials not in config](decisions/data-exchange-0009-credentials-not-in-config.md) | `data-exchange-config.yaml` holds connection parameters only; credentials are injected at deploy time |
| 10 | [Failure classification via failureReason](decisions/data-exchange-0010-failure-classification-via-failurereason.md) | `call.failed` event carries a `failureReason` field so calling domains can distinguish retriable from non-retriable failures |
| 11 | [Partial results for multi-component service calls](decisions/data-exchange-0011-partial-results-for-multi-component-service-calls.md) | Calls with selectable sub-components resolve as completed with a partial result; consumers evaluate sufficiency. Decision 11 describes the planned design: the contracts carry `result: partial` on `call.completed`, and the per-sub-component `matchStatus` is planned. |
| 12 | [Event delivery and audit separation](decisions/data-exchange-0012-event-delivery-and-audit-separation.md) | `/events` delivers results to subscribers; event store is the audit record; `/audit` endpoint deferred |
| 13 | [No PII in request payload](decisions/data-exchange-0013-no-pii-in-request-payload.md) | ExternalServiceCall carries no PII; adapters use system credentials to fetch sensitive fields from the source domain |
| 14 | [Resource type in service config](decisions/data-exchange-0014-resource-type-in-service-config.md) | Decision 14 describes the planned design, with the resource type in the catalog entry. Until then, callers send `requestingResourceType` with each call, and the catalog has no such field. |
| 15 | [Per-service input schemas](decisions/data-exchange-0015-per-service-input-schemas.md) | `data` field is polymorphic on `serviceType`; per-service-type input schema components in OpenAPI, mirroring result schemas (Decision 7) |

---

## Customization

States customize the Data Exchange domain primarily through `data-exchange-config.yaml` overlays and calling domain state machines.

| Customization point | How |
|---|---|
| External service endpoint URLs | Overlay `data-exchange-config.yaml` — blueprint defines federal service entries without `endpoint`; states fill it in |
| Default call mode per service | Set `defaultCallMode` on any ExternalService entry in `data-exchange-config.yaml`; a calling domain can override it per call with `callMode` |
| State-specific services | Add entries to `data-exchange-config.yaml` following the same schema as the blueprint-defined federal entries |
| Result schema extensions | Overlay the per-service-type result schemas in `data-exchange-adapter-openapi.yaml` to capture fields returned by state-specific external service endpoints (see [Decision 7](decisions/data-exchange-0007-service-type-model.md)) |
| When external service calls are triggered | Overlay the calling domain's state machine — Data Exchange is a pure execution layer; trigger logic stays in Intake or Eligibility (see Decision 6) |

## Known gaps

- **Call lifecycle** — no state machine moves a call from `pending`, so the `call.*` events are not generated from the contracts (see [ExternalServiceCall lifecycle](#externalservicecall-lifecycle-planned)).
- **Retry logic** — no defined mechanism for automatic retries on retriable failures (`connection_error`, `service_error`). States will need to implement retry orchestration in their calling domain or adapter layer.
- **Batch calls** — several sources, such as `irs_ievs`, `swica` and `uib`, are usually matched in periodic batches rather than answered per member request. The current model creates one ExternalServiceCall per resource, which does not fit a batch submission pattern. Intake doesn't account for this: for each income Verification it submits a per-member `irs_ievs` and `swica` call alongside `ssa_ievs` and `uib`. Batch support would require a different lifecycle model — likely a parent-level batch submission record with child call records per member result.
- **Result caching and reuse** — no defined policy for reusing a recent result rather than making a new call. States performing repeated determinations on the same household may need to implement caching in their adapter layer.
- **Manual review resolution (planned)** — a result that needs a caseworker to adjudicate it (a `pending_manual_review` status) is not defined in the contracts, and neither is how a caseworker would resolve it. This likely belongs in the Workflow domain (a task type).
- **Audit endpoint** — deferred in Decision 12; access control and data retention requirements must be defined before this can be specified.
- **Rate limiting and usage tracking** — external agencies limit query volume; no mechanism is defined for tracking usage against agency-imposed quotas or rate limits.

## References

- Regulatory: 7 CFR § 272.8, 42 CFR § 435.940–965, 5 U.S.C. § 552a
- Standards: MITA 3.0 Business Architecture, [CloudEvents](../../blueprint-core/docs/concepts/inter-domain-communication.md#cloudevents-envelope)
- Related docs: [Domain Design Overview](concepts/domain-design.md), [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md), [Intake Domain](intake-architecture.md), [Eligibility Domain](eligibility-architecture.md)

### Federal service specifications

Use these sources when designing OpenAPI result and input schemas for each service type (Decision 7).

- **CMS FDSH** — [FDSH Business Service Definitions](https://www.medicaid.gov/state-resource-center/mac-learning-collaboratives/downloads/acct-trnsfr-bsns-serv-def.pdf) — field-level specs for `fdsh_ssa`, `fdsh_vlp`, `fdsh_fti`, `fdsh_medicare`, `fdsh_vci`
- **SSA data exchange index** — [ssa.gov/dataexchange/applications.html](https://www.ssa.gov/dataexchange/applications.html) — index of all SSA data exchange applications
- **SSA SVES/SOLQ** — [SVES/SOLQ Manual](https://www.ssa.gov/dataexchange/documents/sves_solq_manual.pdf) and [SVES Record Layout](https://www.ssa.gov/dataexchange/documents/SVES%20record_July_2017.pdf) — field-level specs for `ssa_ievs`
- **SSA BENDEX** — [BENDEX Manual](https://www.ssa.gov/dataexchange/documents/BENDEXMANUAL2022.pdf) — Title II benefit and earnings data (overlaps with `ssa_ievs` Title II response)
- **SSA SDX** — [SDX Record Data Elements](https://www.ssa.gov/dataexchange/documents/SDX%20record.pdf) — Title XVI SSI data (overlaps with `ssa_ievs` Title XVI response)
- **USCIS SAVE** — [SAVE Verification Process](https://www.uscis.gov/save/about-save/save-verification-process) and [SAVE Tutorial](https://www.uscis.gov/sites/default/files/document/flyers/SAVETutorial%20-%20April%202025%20Updates.pdf) — field-level specs for `save`
