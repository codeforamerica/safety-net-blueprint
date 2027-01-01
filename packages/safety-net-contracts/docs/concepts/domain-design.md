---
description: "How the safety net contracts are divided into domains, what each one owns, and how they work together."
---

# Domain Design

Domain organization, entities, data flow, and safety-net-specific concerns for the safety net contracts. Each domain's own document has the detail; this page is the overview.

## 1. Domain Organization

### Overview

The safety net contracts are organized into 11 domains:

| Domain | Purpose |
|--------|---------|
| **Intake** | The application as the client reports it, and the caseworker's review of it |
| **Eligibility** | Per-program, per-person eligibility decisions for an application |
| **Workflow** | Caseworker tasks, queues and SLA (service-level agreement) deadline tracking |
| **Client Management** | Persistent identity for people across applications and cases |
| **Case Management** | Ongoing client relationships and staff assignments |
| **Data Exchange** | Facade for calls to outside data sources |
| **Document Management** | Files and their metadata |
| **Scheduling** | Appointments |
| **Communication** | Notices and correspondence to clients |
| **Identity & Access** | Users and their roles |
| **Platform** | Cross-resource search and the policy citations registry |

**Cross-cutting concerns:**
- **Communication** - Notices and correspondence can originate from any domain (application received, documents needed, eligibility determined, appointment scheduled, etc.)
- **Reporting** - Each domain exposes data that reporting systems consume; audit events live where actions happen
- **Configuration Management** - see the framework's [Configuration Management](../../../blueprint-core/docs/concepts/api-architecture.md#configuration-management)
- **Observability** - see the framework's [Observability](../../../blueprint-core/docs/concepts/api-architecture.md#observability)
- **Search** - Search across domains
- **Decision Support** - Suggestions about a record in any domain, put in front of the person acting on it; a framework package of its own, [Decision Support](../../../decision-support/docs/decision-support.md)

### Domain Details

#### Intake

The application as the client experiences it — what they report. **[Details →](../intake-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Application** | The submission requesting benefits, with the programs applied for (`programsAppliedFor`) |
| **ApplicationMember** | People on the application, with their `roles`, the programs each applies for, and personal, citizenship and other circumstances |
| **Income, Job, Asset, Expense, Deduction** and other sub-resources | What the household reports, each a collection under the application |
| **Verification** | One verification obligation: a category, how it's fulfilled, and the evidence collected |
| **Interview** | The application's interview obligation: waiver status and when it was completed |

**Key decisions:**
- This is the "source of truth" for what the client told us
- ApplicationMember captures different types of people on an application (household members, non-applying members, authorized representatives, absent parents) via the `roles` field
- Each member specifies which programs they are applying for (`programsAppliedFor`); intake creates one eligibility Decision per member per program from it, and field annotations say which programs each field matters to
- Application is client-facing; eligibility interpretation happens in the Eligibility domain

#### Eligibility

Program-specific interpretation of application data and benefit determination. **[Details →](../eligibility-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Determination** | One per application: tracks progress until every Decision is resolved |
| **Decision** | One per member per program applied for: the outcome (`approved`, `denied`, `ineligible`) and whether it was reached automatically or by a caseworker |

**Key decisions:**
- Eligibility happens at the intersection of: **who** (member) + **what** (program) + **when** (point in time)
- A single application may contain multiple members applying for multiple programs — each combination gets its own Decision
- Eligibility calls the rules through an adapter (`eligibility-adapter-openapi.yaml`): expedited SNAP screening, Medicaid ex parte (deciding from data the agency can get itself, without asking the applicant), and final determination

Not built yet: program-specific groupings such as the SNAP household or Medicaid tax unit, and per-program verification requirements. Recertification and mid-certification changes are planned for Case Management, which would start them when a case nears its review date; eligibility would evaluate them.

#### Workflow

Work items, tasks, and SLA tracking. **[Details →](../workflow-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Task** | A work item requiring action, with its queue, priority, assignment and SLA tracking |
| **Queue** | Organizes tasks for routing; the baseline queues are in `workflow-config.yaml`, and the API can create, change and delete queues at runtime |

SLA types (`workflow-sla-types.yaml`) and metrics (`workflow-metrics.yaml`) are configuration, not resources. The domain event log is the task's audit trail.

**Key decisions:**
- Workflow is about work items: "What needs to be done? Is it on track?"
- Queues organize tasks for routing and monitoring
- Routing and priority rules are expressed as named procedures in the state machine file, not as CRUD entities — the state machine invokes them via `call:` steps
- Verification obligations live in Intake (`Verification`), and the outside checks behind them in Data Exchange; workflow tasks track the casework around them
- Tasks are assigned to users (`assignedToId`, a User in Identity & Access)

#### Client Management

Persistent information about people applying for or receiving benefits. **[Details →](../client-management-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Person** | A de-duplicated individual, served at `/persons`; its fields are still to be defined |

Intake writes the result of identity matching to the member when `client-management.person.match_resolved` arrives. Not built yet: the matching itself. Client Management declares the event, but has no resource or state machine that sends it.

Not built yet — the planned entities:

| Entity | Purpose |
|--------|---------|
| **Relationship** | Connections between people — spouse, parent/child, sibling, etc. |
| **LivingArrangement** | Who the person reports living with (versioned over time) |
| **ContactInfo** | Addresses, phone numbers, email (may change but persists across applications) |
| **Income** | Stable income sources (SSI, SSDI, pensions, retirement, child support) — verified once, rarely changes |
| **Employer** | Past/current employers (optional, for pre-population) |

**Key decisions:**
- A Person is someone applying for or receiving benefits
- People mentioned on applications but not applying (absent parents, sponsors) are NOT persisted as Persons — they exist only in Intake

Planned, with the entities above:
- Relationships are stored from the person's perspective
- Only persist financial data that is stable and provides pre-population value (stable income sources, employer history)
- Do NOT persist point-in-time eligibility data (vehicles, property, bank balances, expenses) — these belong in Intake

#### Case Management

Ongoing client relationships and staff assignments. **[Details →](../case-management-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Case** | The ongoing relationship with a client or household: its members, primary applicant, assigned worker (`assignedToId`) and status |

Not built yet — the planned entities:

| Entity | Purpose |
|--------|---------|
| **Office** | Geographic or organizational unit (county, regional, state) |
| **Assignment** | Who is responsible for what |
| **Caseload** | Workload for a case worker |
| **Team** | Group of case workers |

Staff are Users in Identity & Access, with roles such as `case_worker` and `supervisor`.

**Key decisions:**
- Case Management is about relationships: "Who's handling this? What's the history?"
- Separate from Workflow (which is about work items)
- Planned: Office enables geographic routing and reporting by county/region
- Planned: recertification and renewals start here, when a case nears its review date

#### Communication (Cross-Cutting)

What passes between an organization and the people it serves: messages by email, text, mail or a portal, which any domain can cause. Transcripts of conversations have their own package, Transcription. **[Details →](../communication-architecture.md)** · **[Transcription →](../../../transcription/docs/transcription.md)**

Communication has no resources yet. It declares one event, `communication.notice.sent`, which Intake subscribes to.

Not built yet — the planned entities:

| Entity | Purpose |
|--------|---------|
| **Notice** | Official communication (approval, denial, request for information (RFI), etc.) |
| **Correspondence** | Other communications |
| **DeliveryRecord** | Tracking of delivery status |

**Key decisions (planned, with the entities above):**
- Communication is cross-cutting because notices can be triggered by events in any domain:
  - Intake: "Application received", "Documents needed" (from its verifications)
  - Eligibility: "Approved", "Denied", "Request for information"
  - Scheduling: "Interview scheduled"
  - Case Management: "Case worker assigned"
- Entities live in a Communication domain but are consumed/triggered by all domains

#### Search (Cross-Cutting)

Search across domains, served by the Platform domain at `/search`. **[Details →](../search-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **SearchResult** | Uniform result shape with typed attributes for consistent rendering |
| **SearchFacet** | Per-type result counts for filtering UI |

**Key decisions:**
- Search is cross-cutting because it queries across all domains (persons, cases, applications, tasks, appointments)
- Uniform result shape — clients render results without per-type logic
- Typed attributes let clients format dates and currency without per-type rendering code

#### Data Exchange

External service integrations — a facade for all interactions with IRS, SSA, USCIS SAVE, state wage databases, and other external data sources: one API other domains call, in front of the many outside services it calls for them. **[Details →](../data-exchange-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **ExternalService** | Catalog of available external data sources, served at `/services` and defined at deployment time in `data-exchange-config.yaml` |
| **ExternalServiceCall** | Runtime resource tracking a single external service call from submission through resolution, served at `/service-calls` |

**Key decisions:**
- Data Exchange acts as a facade — other domains call Data Exchange; Data Exchange calls external services
- Planned: both sync (blocking, result inline) and async (event-driven, calling domain waits) call modes; the call lifecycle isn't built yet
- ExternalService catalog is defined in `data-exchange-config.yaml`; the blueprint defines known federal service entries (IRS, SSA, USCIS SAVE); states overlay with their endpoint configuration
- Planned: domain events emitted as a call progresses (`data-exchange.call.submitted`, `completed`, `failed`, `timed_out`) as the record of each call, which helps a state document its federal data matching
- Intake's `Verification` records reference ExternalServiceCall records in their evidence

#### Scheduling

Time-based coordination. **[Details →](../scheduling-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Appointment** | Scheduled interaction between a staff member and a person |

Not built yet: **Schedule** (staff/resource availability windows — [FHIR Schedule](https://hl7.org/fhir/schedule.html)) and **Slot** (bookable time segments within a schedule — [FHIR Slot](https://hl7.org/fhir/slot.html)).

**Key decisions:**
- An interview is scheduled as an Appointment with `appointmentType` `interview` — FHIR has no separate Interview resource. Intake's Interview record tracks the obligation. Not built yet: listing its appointments; the Appointment has no field naming the interview it's for.
- **Reminder** belongs in the Communication cross-cutting domain — FHIR handles notifications via Communication resources

#### Document Management

Files and their metadata. **[Details →](../document-management-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **Document** | A document across all its versions: its type, title, lifecycle state and legal hold |
| **DocumentVersion** | One uploaded file; the bytes are served at `/document-versions/{documentVersionId}/content` |
| **DocumentType** | Configuration for a kind of document, including its retention; defined in `document-management-config.yaml` |
| **DocumentLink** | Associates a document with a program record, such as an application or case |

#### Identity & Access

Users and their roles. **[Details →](../identity-access-architecture.md)**

| Entity | Purpose |
|--------|---------|
| **User** | A staff member or other person who signs in, with their roles |

---

## 2. Data Flow Between Domains

Domains work together through events: each reacts to the others' events in its state machine. Intake, Eligibility and Workflow have state machines; the other domains send events but don't yet react to any.

From submission to close, an application goes like this:

1. Intake submits the application and sends `intake.application.submitted`. Workflow creates a review task; Eligibility creates a Determination; Intake creates verification obligations, and each electronic one calls Data Exchange.
2. Intake creates one Decision per member per program on `eligibility.determination.created`. A SNAP Decision starts expedited screening; a Medicaid Decision starts data exchange calls for ex parte evaluation.
3. A caseworker claims the review task (`workflow.task.claimed`); Intake opens the application and creates its interview.
4. Data Exchange results (`data-exchange.call.completed`) satisfy verifications or mark them inconclusive; identity matches (`client-management.person.match_resolved`) are written to members (not built yet: nothing sends that event).
5. The caseworker completes the review (`intake.application.review_completed`); Eligibility calls the adapter's final determination for each pending Decision. Each resolved Decision (`eligibility.decision.completed`) is recorded on its member. Not built yet: resolving a Decision from the adapter's answer — the state machine doesn't read the answer, and an adapter can't call back in.
6. When every Decision is resolved, Eligibility completes the Determination; Intake closes the application. Workflow then approves the review task if it's `pending_review`, completes it if it's `in_progress`, or cancels it if it's still `pending`, and completes any `determination_approval` task.

Not built yet: Client Management matching members to Person records, an uploaded document satisfying a verification (the upload event carries no verification id), linking a scheduled appointment to the application's interview, Case Management creating a case when intake closes, and Communication sending notices on these events.

**Flow notes:**
- **MAGI Medicaid** (Medicaid under the Modified Adjusted Gross Income rules) can often be determined automatically without caseworker involvement (no asset test, standardized income rules, electronic data verification)
- **SNAP and TANF** typically require caseworker review due to asset tests, complex household rules, and interview requirements

---

## 3. Safety-Net-Specific Concerns

### Regulatory/Compliance

| Concern | Example |
|---------|---------|
| **Mandated timelines** | SNAP: 30-day processing, 7-day expedited; Medicaid: 45-day determination |
| **SLA tracking** | Federal reporting on timeliness rates |
| **Audit trails** | Actions must be documented for federal audits |
| **Notice requirements** | Specific notices at specific points (denial, approval, RFI) |

### Multi-Program Complexity

| Concern | Example |
|---------|---------|
| **One application, multiple programs** | Client applies for SNAP, Medicaid, and TANF together |
| **Multiple clients per application** | Household members each applying for different programs |
| **Program-specific households** | SNAP household ≠ Medicaid tax unit ≠ IRS tax household |
| **Different timelines per program** | SNAP 30-day vs Medicaid 45-day |

### Operational

| Concern | Example |
|---------|---------|
| **Document verification** | Tasks to verify income, identity, residency (program-specific) |
| **Request for Information (RFI)** | Client has X days to respond before adverse action |
| **Inter-agency handoffs** | Tasks may transfer between county offices, state agencies |
| **Accommodations** | Language, disability, or other special handling flags |
| **Caseload management** | Assigning/balancing work across case workers |
| **Recertification** | Periodic re-evaluation of eligibility |
| **Appeals** | Formal appeal processes with their own timelines |

### Privacy

| Concern | Example |
|---------|---------|
| **PII protection** | All domains contain sensitive information |
| **Role-based access** | Different visibility for workers, supervisors, auditors |

---

## 4. Domain Documents

| Domain | File |
|--------|------|
| Intake | [intake-architecture.md](../intake-architecture.md) |
| Eligibility | [eligibility-architecture.md](../eligibility-architecture.md) |
| Workflow | [workflow-architecture.md](../workflow-architecture.md) |
| Client Management | [client-management-architecture.md](../client-management-architecture.md) |
| Case Management | [case-management-architecture.md](../case-management-architecture.md) |
| Data Exchange | [data-exchange-architecture.md](../data-exchange-architecture.md) |
| Document Management | [document-management-architecture.md](../document-management-architecture.md) |
| Scheduling | [scheduling-architecture.md](../scheduling-architecture.md) |
| Communication | [communication-architecture.md](../communication-architecture.md) |
| Identity & Access | [identity-access-architecture.md](../identity-access-architecture.md) |
| Search | [search-architecture.md](../search-architecture.md) |
| Transcription | [transcription.md](../../../transcription/docs/transcription.md) |
| Decision Support | [decision-support.md](../../../decision-support/docs/decision-support.md) |

Reporting aggregates data from other domains and doesn't have its own design doc. For operational concerns (Configuration Management, Observability), see [API Architecture](../../../blueprint-core/docs/concepts/api-architecture.md).

---

## 5. Shared Components

List endpoints, pagination, search syntax and the other REST patterns every domain shares come from the framework; see [REST Resource Patterns](../../../blueprint-core/docs/conventions/resources.md#list-endpoints). States change them with an overlay; see the [Overlay Guide](../../../blueprint-core/docs/guides/overlay-guide.md).

---

## Related Documents

| Document | Description |
|----------|-------------|
| [Contract-Driven Architecture](../../../blueprint-core/docs/concepts/contract-driven-architecture.md) | What a domain's contracts are |
| [API Architecture](../../../blueprint-core/docs/concepts/api-architecture.md) | API organization, vendor independence, operational architecture |
| [conventions/](../../../blueprint-core/docs/conventions/) | API design conventions |
