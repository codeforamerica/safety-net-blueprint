---
description: "Calls to outside agencies and data sources, such as the IRS, SSA and USCIS SAVE."
---

# Data Exchange Domain

The Data Exchange domain defines the contract surface for all interactions between the blueprint and external agencies and data sources — IRS, SSA, USCIS SAVE, state wage databases, and others. Vendor comparisons draw on IBM Cúram, ServiceNow, Salesforce Government Cloud, and the MITA 3.0 framework. Regulatory context references 7 CFR § 272.8 and 42 CFR § 435.940–965.

> **Planned:** the general part of this domain — the service catalog, the call
> and its lifecycle, the result events — moves into the framework when its first
> AI service type is built, and the federal service types stay here, added to
> it. Service types then come from a registry rather than a fixed list. See
> [AI Services](../../../docs/architecture/cross-cutting/ai-services.md#ai-calls-as-data-exchange-services).

## Overview

The Data Exchange domain acts as a facade for all external service interactions. Calling domains (Eligibility, Workflow, Client Management) initiate requests — directly via Data Exchange endpoints or via rules in their own domain that trigger a submission when a relevant event occurs. Data Exchange executes the call, tracks the lifecycle, and emits result events that calling domains subscribe to in order to resume. It owns the catalog of available external services and the lifecycle of every external call made. It does not own the policy decisions that determine whether external data is needed, when to request it, or what to do with the result — those stay in the calling domain.

### How the pattern works

Three actors collaborate on every external service call:

**Calling domain** (e.g., Intake) submits a service call with two fields: the configured service to run (`serviceId`) and the ID of the record that triggered the call (`requestingResourceId`). No PII — no SSN, name, or date of birth — travels through the Data Exchange API surface. The calling domain also attaches any context it needs to resume when the result arrives (e.g., which verification obligation to update) as metadata on the service call.

**Adapter** (state-implemented code behind the Data Exchange endpoints) receives the submission, looks up the resource type for that service from the ExternalService catalog (`data-exchange-config.yaml`), fetches the sensitive input fields it needs directly from the source domain using system credentials, and calls the external service. The adapter is the only actor that ever touches PII.

**ExternalService catalog** (`data-exchange-config.yaml`) declares the resource path adapters fetch for each service type (e.g., `fdsh_ssa` → `intake/applications/members`), the default call mode, and the programs each service supports. States overlay this file to add their endpoint URLs. No credentials live here.

When the external service responds, the adapter posts the result back, a `call.completed` event fires, and the calling domain's rules resume — reading the metadata it attached earlier to route the result to the right record.

## What happens during a data exchange request

1. A caseworker or automated process determines that external data is needed — to verify income, confirm identity, check immigration status, or confirm no duplicate enrollment exists across programs or states. (7 CFR § 272.8, 42 CFR § 435.940)
2. The requesting process submits a call to the Data Exchange domain, identifying the service and providing the required input data. Automated flows may trigger this submission based on prior events without direct caseworker action.
3. For synchronous requests, the Data Exchange domain calls the external source and returns the result before the requesting process continues.
4. For asynchronous requests, the Data Exchange domain acknowledges the submission and the calling process enters a waiting state. The call is routed to the external source.
5. When the external source responds, the call resolves and a result event is emitted. The calling process resumes based on the result.
6. Every call transition emits a domain event conforming to the platform CloudEvents format. These events constitute the immutable audit record required for federal data matching compliance. (7 CFR § 272.8(d), 42 CFR § 435.945)

## Regulatory requirements

### Federal data exchange mandates

| Program | Requirement | Citation | Notes |
|---|---|---|---|
| SNAP | Income and Eligibility Verification System (IEVS) — agencies must query SSA, IRS, and state wage records | 7 CFR § 272.8 | Required quarterly for active cases |
| Medicaid | Electronic verification of income, citizenship, and immigration status | 42 CFR § 435.940–965 | MAGI Medicaid requires real-time hub queries |
| All programs | Computer Matching and Privacy Protection Act — data matching requires formal agreements | 5 U.S.C. § 552a | Agreement management is an operational state responsibility; out of scope for the blueprint contract layer |

### Standard data exchange sources

Federal data exchange services fall into two categories:

**CMS Federal Data Services Hub (FDSH)** — a CMS-operated routing layer that connects state eligibility systems to multiple federal data sources through a single interface. FDSH exposes discrete named services that can be called selectively; it is not a single bundled call. States configure which FDSH services to invoke based on the eligibility factor being verified. See [Decision 7](decisions/data-exchange-0007-service-type-model.md).

**Income and Eligibility Verification System (IEVS)** — a federal mandate (7 CFR § 272.8, 45 CFR § 205.51) requiring states to query SSA, IRS, state wage records, and unemployment insurance. IEVS is a regulatory framework, not a single service — the underlying systems are separate with distinct interfaces, response schemas, and query cycles. See [Decision 7](decisions/data-exchange-0007-service-type-model.md).

Other federal services: USCIS SAVE (immigration status), inter-state enrollment hubs (duplicate benefit checks), and SSA correctional facility data (incarceration status).

## Entity model

### ExternalService

The catalog of available external data sources. Each entry describes a type of external service the agency can call. Entries are defined at deployment time in `data-exchange-config.yaml` — not created via API at runtime. The blueprint defines entries for known federal services (IRS, SSA, USCIS SAVE, state wage databases); states overlay those entries with their endpoint configuration and add any state-specific services following the same schema.

Key fields:
- `id` — unique identifier
- `name` — human-readable name (e.g., "SSA Death Master File")
- `serviceType` — the specific federal service interface this entry represents: `fdsh_ssa`, `fdsh_vlp`, `fdsh_fti`, `fdsh_medicare`, `fdsh_vci`, `ssa_ievs`, `irs_ievs`, `swica`, `uib`, `save`, `enrollment_check`, `incarceration_check`. See [Decision 7](decisions/data-exchange-0007-service-type-model.md) for the full service type reference.
- `defaultCallMode` — `sync` or `async`
- `programs` — which programs use this service (`snap`, `medicaid`, `tanf`, or `all`)
- `requestingResourceType` — the resource type adapters fetch when executing the call (e.g., `intake/applications/members`); adapters look this up from the catalog rather than callers passing it per-call. See [Decision 14](decisions/data-exchange-0014-resource-type-in-service-config.md).

### ExternalServiceCall

The runtime resource tracking a single external service call from submission through resolution. Governs the call lifecycle and serves as the correlation handle adapters use when calling back with a result.

Key fields:
- `id`, `createdAt`, `updatedAt` — standard resource fields; `createdAt` is when the call was submitted, `updatedAt` when status last changed
- `serviceId` — which ExternalService was called
- `callMode` — `sync` or `async` for this specific call
- `status` — current state in the call lifecycle
- `requestingResourceId` — the resource that triggered the call (task ID, determination ID, etc.); combined with `serviceId`, serves as the idempotency key (see [Decision 8](decisions/data-exchange-0008-idempotency-via-requestingresourceid-serviceid.md))
- `data` — optional object for non-PII per-call context fields (e.g., which programs to check); polymorphic on `serviceType` — each service type has a corresponding OpenAPI input schema component that defines the valid fields. See [Decision 15](decisions/data-exchange-0015-per-service-input-schemas.md).

The ExternalServiceCall request body carries no PII input payload (SSN, name, date of birth, etc.). Adapters retrieve sensitive fields from the source domain using `requestingResourceId` and the `requestingResourceType` declared in the service catalog entry. See [Decision 13](decisions/data-exchange-0013-no-pii-in-request-payload.md) and [Decision 14](decisions/data-exchange-0014-resource-type-in-service-config.md).

All other call metadata — requesting domain, timestamps of individual transitions, result payload — is captured in the CloudEvents emitted on each lifecycle transition. The trace context propagated in CloudEvent headers links the call back to the originating request.

## ExternalServiceCall lifecycle

### States

| State | Description | SLA clock |
|---|---|---|
| `pending` | Call submitted, awaiting external source response | running |
| `completed` | External source responded successfully | stopped |
| `failed` | External source returned an error or rejection | stopped |
| `timed_out` | No response received within the configured window | stopped |

### Key transitions

- **submit → pending** — call is submitted to the external source (async mode)
- **complete → completed** — external source responded successfully
- **fail → failed** — external source returned an error
- **timeout → timed_out** — response window elapsed without a result

For sync calls, the call record moves directly to `completed` or `failed` within the same request — it does not sit in `pending`.

## Domain events

### Event types

Data Exchange emits lifecycle events on ExternalServiceCall transitions. Calling domains subscribe to result events to resume their waiting state machine transitions.

### Event catalog

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `data-exchange.call.submitted` | Calling domain needs confirmation the call is in flight before entering a waiting state | submit transition | Workflow, Eligibility |
| `data-exchange.call.completed` | Calling domain must resume its lifecycle when a result arrives | complete transition | Workflow, Eligibility, Client Management |
| `data-exchange.call.failed` | Calling domain must handle failure — create a follow-up task, notify, or proceed without the data | fail transition | Workflow, Eligibility |
| `data-exchange.call.timed_out` | Timeout must be treated differently from failure — may warrant retry or escalation | timeout transition | Workflow, Eligibility |

## Out of scope

- **Policy decisions about when to call external services** — the rules that determine when a verification is needed live in the calling domain (Eligibility, Workflow), not in Data Exchange. See [Decision 6](decisions/data-exchange-0006-calling-domains-own-subscription-logic.md).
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
| 4 | [VerificationSource superseded](decisions/data-exchange-0004-verificationsource-superseded.md) | Workflow's planned VerificationSource is replaced by ExternalService/ExternalServiceCall |
| 5 | [Events as audit trail; ExternalServiceCall for lifecycle](decisions/data-exchange-0005-events-as-audit-trail-externalservicecall-for-lifecycle.md) | CloudEvents log is the immutable audit record; ExternalServiceCall governs the call lifecycle and serves as the correlation handle |
| 6 | [Calling domains own subscription logic](decisions/data-exchange-0006-calling-domains-own-subscription-logic.md) | The rules that determine when to call an external service live in the calling domain, not in Data Exchange |
| 7 | [Service type model](decisions/data-exchange-0007-service-type-model.md) | Twelve discrete service types reflecting actual federal service interfaces; FDSH services prefixed `fdsh_`; IEVS sources as separate types |
| 8 | [Idempotency via requestingResourceId + serviceId](decisions/data-exchange-0008-idempotency-via-requestingresourceid-serviceid.md) | Duplicate submissions are detected by checking for an existing pending call on the same resource and service |
| 9 | [Credentials not in config](decisions/data-exchange-0009-credentials-not-in-config.md) | `data-exchange-config.yaml` holds connection parameters only; credentials are injected at deploy time |
| 10 | [Failure classification via failureReason](decisions/data-exchange-0010-failure-classification-via-failurereason.md) | `call.failed` event carries a `failureReason` field so calling domains can distinguish retriable from non-retriable failures |
| 11 | [Partial results for multi-component service calls](decisions/data-exchange-0011-partial-results-for-multi-component-service-calls.md) | Calls with selectable sub-components resolve to `completed` with `matchStatus: partial`; consumers evaluate sufficiency |
| 12 | [Event delivery and audit separation](decisions/data-exchange-0012-event-delivery-and-audit-separation.md) | `/events` delivers results to subscribers; event store is the audit record; `/audit` endpoint deferred |
| 13 | [No PII in request payload](decisions/data-exchange-0013-no-pii-in-request-payload.md) | ExternalServiceCall carries no PII; adapters use system credentials to fetch sensitive fields from the source domain |
| 14 | [Resource type in service config](decisions/data-exchange-0014-resource-type-in-service-config.md) | Resource type declared in the ExternalService catalog entry; callers pass only `serviceId` and `requestingResourceId` |
| 15 | [Per-service input schemas](decisions/data-exchange-0015-per-service-input-schemas.md) | `data` field is polymorphic on `serviceType`; per-service-type input schema components in OpenAPI, mirroring result schemas (Decision 7) |

---

## Customization

States customize the Data Exchange domain primarily through `data-exchange-config.yaml` overlays and calling domain rules.

| Customization point | How |
|---|---|
| External service endpoint URLs | Overlay `data-exchange-config.yaml` — blueprint defines federal service entries with placeholder config; states fill in their endpoint URLs |
| Default call mode per service | Set `defaultCallMode` on any ExternalService entry in `data-exchange-config.yaml`; can be overridden per call by the calling domain |
| State-specific services | Add entries to `data-exchange-config.yaml` following the same schema as the blueprint-defined federal entries |
| Result schema extensions | Overlay per-service-type result schemas in the OpenAPI spec to capture additional fields returned by state-specific external service endpoints (see [Decision 7](decisions/data-exchange-0007-service-type-model.md)) |
| When external service calls are triggered | Overlay the calling domain's rules YAML — Data Exchange is a pure execution layer; trigger logic stays in Eligibility, Workflow, or Client Management (see Decision 6) |

## Known gaps

- **Retry logic** — no defined mechanism for automatic retries on retriable failures (`connection_error`, `service_error`). States will need to implement retry orchestration in their calling domain rules or adapter layer.
- **Batch calls** — several service types (`irs_ievs`, `swica`, and quarterly `ssa_ievs`) are inherently batch-only: they operate on files submitted periodically rather than per-member requests. The current model creates one ExternalServiceCall per resource, which does not fit a batch submission pattern. Batch support would require a different lifecycle model — likely a parent-level batch submission record with child call records per member result.
- **Result caching and reuse** — no defined policy for reusing a recent result rather than making a new call. States performing repeated determinations on the same household may need to implement caching in their adapter layer.
- **Manual review resolution** — when a call result carries `matchStatus: pending_manual_review`, there is no defined mechanism for a caseworker to adjudicate and resolve the pending status. This likely belongs in the Workflow domain (a task type) but is not yet designed.
- **Audit endpoint** — deferred in Decision 12; access control and data retention requirements (#216) must be defined before this can be specified.
- **Rate limiting and usage tracking** — external agencies limit query volume; no mechanism is defined for tracking usage against agency-imposed quotas or rate limits.
- **Intake rules mismatch** — the current `intake-rules.yaml` creates `data-exchange/service-calls` resources with `applicationId` and `requestedAt`, but the ExternalServiceCall contract requires `serviceId`, `requestingResourceId`, and optionally `callMode` and `data`. This will be corrected when the data exchange OpenAPI contract is implemented (see #240).

## References

- Regulatory: 7 CFR § 272.8, 42 CFR § 435.940–965, 5 U.S.C. § 552a
- Standards: MITA 3.0 Business Architecture, CloudEvents
- Related docs: [Domain Design Overview](concepts/domain-design.md), [Contract-Driven Architecture](../../blueprint-core/docs/concepts/contract-driven-architecture.md), [Workflow Domain](workflow-architecture.md)

### Federal service specifications

Use these sources when designing OpenAPI result and input schemas for each service type (Decision 7).

- **CMS FDSH** — [FDSH Business Service Definitions](https://www.medicaid.gov/state-resource-center/mac-learning-collaboratives/downloads/acct-trnsfr-bsns-serv-def.pdf) — field-level specs for `fdsh_ssa`, `fdsh_vlp`, `fdsh_fti`, `fdsh_medicare`, `fdsh_vci`
- **SSA data exchange index** — [ssa.gov/dataexchange/applications.html](https://www.ssa.gov/dataexchange/applications.html) — index of all SSA data exchange applications
- **SSA SVES/SOLQ** — [SVES/SOLQ Manual](https://www.ssa.gov/dataexchange/documents/sves_solq_manual.pdf) and [SVES Record Layout](https://www.ssa.gov/dataexchange/documents/SVES%20record_July_2017.pdf) — field-level specs for `ssa_ievs`
- **SSA BENDEX** — [BENDEX Manual](https://www.ssa.gov/dataexchange/documents/BENDEXMANUAL2022.pdf) — Title II benefit and earnings data (overlaps with `ssa_ievs` Title II response)
- **SSA SDX** — [SDX Record Data Elements](https://www.ssa.gov/dataexchange/documents/SDX%20record.pdf) — Title XVI SSI data (overlaps with `ssa_ievs` Title XVI response)
- **USCIS SAVE** — [SAVE Verification Process](https://www.uscis.gov/save/about-save/save-verification-process) and [SAVE Tutorial](https://www.uscis.gov/sites/default/files/document/flyers/SAVETutorial%20-%20April%202025%20Updates.pdf) — field-level specs for `save`
