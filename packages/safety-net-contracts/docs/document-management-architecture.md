---
description: "Uploaded files and their metadata: receipt, versions, storage and retention."
---

# Document Management Domain

This document covers the design of the document management domain in the Safety Net Blueprint. Vendor comparisons draw on enterprise content management (ECM) platforms — products that store, version and govern an organization's documents — and on case management platforms IBM Cúram and Salesforce Government Cloud. Records management standards referenced include ISO 15489:2016 and DoD 5015.2.

## Overview

The document management domain is the central store for uploaded files and their metadata across all safety net programs. It manages the receipt, versioning, storage, and records lifecycle of documents submitted as evidence — pay stubs, citizenship certificates, utility bills, lease agreements, and similar verification materials. It is meant to produce events that other parts of the system use to track whether a required document has been received, but it does not determine whether a document is sufficient, accurate, or satisfies any program requirement — those determinations belong to the domains that manage those assessments.

**What is built:** uploading a document with its first version, uploading further versions, reading a version's content, editing a document's title and date, per-domain metadata, document types (config-seeded and added through the API), and links between documents and subjects. Like every REST resource, these send [lifecycle events](../../blueprint-core/docs/conventions/events.md#lifecycle-events): `document.created`, `document.updated`, `document_type.created`, `document_type.deleted` and `document_link.created`. The `document_version.created` event is declared, but the reference mock doesn't send it (see [Event catalog](#event-catalog)).

**Not built yet:** the records management lifecycle. There is no `document-management-state-machine.yaml` (a [state machine](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md) contract), so nothing moves a document out of `active`, sets `legalHold`, computes `retentionDeadline`, or approves disposition. The other domain events in the [event catalog](#event-catalog) are planned.

## What happens during document management

1. A document is uploaded, creating a record with a type and title alongside its first version. See [Decision 9](decisions/document-management-0009-document-creation-model.md).
2. If a document needs to be replaced or corrected, a new version is uploaded. Each upload produces a new version record; previous versions are preserved.
3. A document may be linked to any number of program records — applications and cases — so the same document can serve multiple programs without duplication.
4. When the retention trigger condition is met — determined by the document type — the document's retention period begins. Federal regulations set minimum periods that records must be kept before they are eligible for destruction (for SNAP, 7 CFR § 272.1(f)).
5. At the end of the retention period, the document enters review for disposition.
6. Documents under legal hold are excluded from disposition regardless of retention status.
7. Eligible documents are destroyed according to the disposition decision.

Steps 1–3 are built. Steps 4–7 are planned.

## Regulatory requirements

### Retention periods

| Program | Minimum retention | Citation | Notes |
|---|---|---|---|
| SNAP | 3 years from the month of origin of each record; fiscal records 3 years from fiscal or administrative closure | [7 CFR § 272.1(f)](https://www.law.cornell.edu/cfr/text/7/272.1) | Federal floor; states may require longer |
| Medicaid estate recovery | State-defined | 42 CFR § 433.36 | The regulation sets no retention period; a state may keep records an estate claim depends on until the claim is resolved |

### HIPAA requirements

Documents containing protected health information — common in Medicaid, CHIP, and long-term care applications — must meet HIPAA technical safeguard requirements for access controls, audit controls, and integrity (45 CFR § 164.312). The document management domain is meant to provide the audit trail and access event record; encryption at rest and in transit is handled by the storage layer.

### Records management standards

ISO 15489:2016 defines the properties of trustworthy records (authenticity, reliability, integrity, usability) and is the international guidance standard for records management programs. It is not a certifiable standard. The lifecycle here (active → retained → pending_disposition → destroyed), with disposition approval and legal hold, is modeled on DoD 5015.2's disposition requirements. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).

## Entity model

[Spec: `document-management-openapi.yaml`](../src/domains/document-management/document-management-openapi.yaml)

### Document

The core record representing a document across all its versions. It holds the document's identity, type, and the correlation context callers have attached; the actual file content is stored in DocumentVersion records. See [Decision 1](decisions/document-management-0001-two-level-document-model.md) for why a two-level model is used.

Created with `POST /documents` as a multipart request (an HTML-form-style body that carries the file and the other fields together: `file`, `documentTypeId`, `title`, optional `documentDate` and `metadata`), which creates the first version in the same request. `PATCH /documents/{documentId}` changes only `title` and `documentDate`.

Key fields:
- `id` — UUID
- `documentTypeId` — links to the DocumentType for this document; determines the retention period and which event starts the retention clock
- `title` — human-readable label set by the uploading caller (e.g., "John Smith — Pay Stub March 2026"), distinct from the upload filename
- `documentDate` — optional date representing the document's own date (e.g., the date printed on a pay stub or bank statement); set by the uploading caller; meant to be required when `DocumentType.retentionTrigger = document_date`, though nothing enforces that; distinct from `DocumentVersion.createdAt`, which is the upload timestamp
- `metadata` — correlation context callers attach (e.g., an application ID, a verification reference, an e-signature envelope ID); stored without interpretation, structured as nested objects keyed by domain name (`{ "intake": { "verificationId": "..." } }`, the framework's [context passthrough](../../blueprint-core/docs/patterns/context-passthrough.md) pattern) so each caller manages its own namespace without overwriting another's. Set at upload, or afterward with `PUT` and `DELETE /documents/{documentId}/metadata/{domain}`. See [Decision 2](decisions/document-management-0002-context-pass-through-model.md) and [Decision 12](decisions/document-management-0012-metadata-mutability-and-update-model.md).
- `lifecycleState` — `active`, `retained`, `pending_disposition` or `destroyed`; where the document is in its records management lifecycle. Set to `active` on upload; nothing changes it yet. See [Document lifecycle](#document-lifecycle-planned).
- `legalHold` — true/false flag, independent of lifecycle state; meant to prevent the document from advancing to disposition until the hold is lifted, as DoD 5015.2 describes. Set to `false` on upload; no operation sets it yet. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).
- `latestVersionId` — links to the most recent DocumentVersion, so consumers do not need to sort version history to find the current file. See [Decision 1](decisions/document-management-0001-two-level-document-model.md).
- `retentionDeadline` — the date when the retention period ends: the trigger event timestamp plus `DocumentType.retentionYears`. Null until the document enters `retained`, which is planned.
- `dispositionApprovedBy` — identity of the records manager who authorized destruction, for the destruction certificate; null until the document enters `destroyed`. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).
- `dispositionApprovedAt` — when destruction was authorized; the definitive date for the destruction certificate, distinct from `updatedAt`; null until the document enters `destroyed`. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).

### DocumentVersion

An immutable record of a specific file upload. Each upload creates a new version; previous versions are preserved so caseworkers can see which file was current at any point in time and auditors can verify which version was reviewed at a benefits determination. The file bytes are stored in the storage backend.

Further versions are uploaded with `POST /documents/{documentId}/document-versions`. A version is read with `GET /document-versions/{documentVersionId}` and its file with `GET /document-versions/{documentVersionId}/content`. The contract defines that as a download of the file's bytes; the reference mock stores no bytes and returns a JSON description of the version instead.

Key fields:
- `id` — UUID
- `documentId` — links to the parent Document
- `versionNumber` — sequential integer assigned on creation; enables ordering and audit references (e.g., "version reviewed at determination was v2")
- `fileName` — original filename as uploaded; distinct from `Document.title`; needed for download and display
- `mimeType` — the file's MIME type, the standard label for its format (e.g., `application/pdf`); sets the `Content-Type` on delivery and can gate accepted file types
- `sizeBytes` — file size in bytes; supports storage quota management and upload validation
- `uploadedById` — identity of the uploader. The framework's [audit trail](../../blueprint-core/docs/patterns/audit-trail.md) pattern keeps who changed a record in the event log, not in changed-by fields; this field is kept anyway because who submitted a file is a fact about the document that caseworkers and records staff read, not only history. It also helps the chain of custody HIPAA's audit controls (45 CFR § 164.312) call for
- `createdAt` — upload timestamp; the authoritative record of when the file was received, independent of storage backend metadata
- `contentHash` — SHA-256 hash of the file bytes, computed on upload. See [Decision 7](decisions/document-management-0007-duplicate-detection.md).

See [Decision 1](decisions/document-management-0001-two-level-document-model.md).

### DocumentType

Defines the category and retention rules for a class of documents (e.g., `birth_certificate`, `state_id`). Determines how long documents of that type must be kept and what event starts the retention clock. Baseline types are loaded from `document-management-config.yaml`; states add program-specific types with `POST /document-types`. See [Decision 4](decisions/document-management-0004-documenttype-as-config-managed-resource.md).

Key fields:
- `id` — UUID
- `name` — the type's name
- `source` — `system` (seeded from the config file) or `user` (created through the API). A `DELETE` of a `system` type is refused with `409` and the code `CONFIG_MANAGED`. This is the framework's [config-managed resources](../../blueprint-core/docs/conventions/resources.md#config-managed-resources) convention, with `source` typed by `ConfigSource`.
- `retentionYears` — retention period; the SNAP federal floor is 3 years (7 CFR § 272.1(f))
- `retentionTrigger` — the event that starts the retention clock for this document type: `case_closure`, `application_denial`, `document_date` or `submission_date`. A pay stub's retention period starts when the case closes, while a document with a specific date on its face may start from that date. `document_date` is meant to require `Document.documentDate` at upload. See [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md).

### DocumentLink

Records that a document is associated with an application or case. Enables cross-program reuse — a single document can satisfy obligations for multiple programs without being copied — and is meant to track when each subject closes so the retention clock starts at the right time. Created with `POST /document-links`; listed with `GET /document-links`, filterable by document, subject and subject type. See [Decision 3](decisions/document-management-0003-document-subject-association-model.md).

Key fields:
- `id` — UUID
- `documentId` — links to the Document this association belongs to
- `subjectType` — what kind of record the document is linked to: `application` or `case`; states add values via [overlay](../../blueprint-core/docs/guides/overlay-guide.md) (e.g., `appeal`, `redetermination`, `member`)
- `subjectId` — ID of the linked record
- `linkedBy` — identity of who created the link. Kept on the record, like `uploadedById`, because who associated a document with a case is part of the document's evidence record; the change history itself is in the event log ([audit trail](../../blueprint-core/docs/patterns/audit-trail.md))
- `createdAt`
- `closedAt` — null while the subject is open; meant to be set when the subject closes and used as the trigger timestamp for `case_closure` and `application_denial` retention triggers; for documents linked to multiple subjects, the latest `closedAt` across all links is used. No operation sets it yet.

## Document lifecycle (planned)

**Not built yet:** there is no state machine for documents. `lifecycleState` is `active` on upload and nothing changes it.

### States

| State | Description |
|---|---|
| `active` | Document is in active use and available for access |
| `retained` | Retention trigger has fired; the document is past active use but must be kept for the full retention period before it can be reviewed for destruction — the minimum period is set by federal regulation |
| `pending_disposition` | Retention period has elapsed; the document is held for a records manager to approve or defer destruction, a review step modeled on DoD 5015.2 |
| `destroyed` | Document has been disposed of; file content is no longer accessible (the content endpoint returns `410`), but the record stays so there is permanent proof of what was destroyed, when, and who authorized it. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md). |

### Key transitions

- **upload → active** — built: document and first version created in a single step on upload; document is active immediately. See [Decision 9](decisions/document-management-0009-document-creation-model.md).
- **retention trigger fires → retained** — for `case_closure` and `application_denial` triggers: all linked `DocumentLink.closedAt` values are set; for `document_date` and `submission_date` triggers: the configured condition is met; retention clock starts and `retentionDeadline` is computed. See [Decision 3](decisions/document-management-0003-document-subject-association-model.md).
- **retention period elapsed → pending_disposition** — when `retentionDeadline` is reached and `legalHold` is false, the document moves to `pending_disposition` without a manual check; documents on legal hold remain in `retained` until the hold is lifted
- **disposition approved → destroyed** — a records manager approves disposition through a `POST /documents/{documentId}/approve-disposition` endpoint; the Document moves to `destroyed` and `dispositionApprovedBy` / `dispositionApprovedAt` are set; version metadata is retained as the audit record of destruction but file content is no longer accessible; physical deletion of file bytes from storage is handled by the storage layer. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).
- **legalHold = true** — blocks advancement from `active` or `retained` regardless of retention schedule; document stays in its current state until hold is lifted. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).

Retention deadlines are date-based regulatory requirements, not performance targets. There are no deadlines for upload or retrieval — performance targets are handled by the storage layer.

## Domain events

### Event catalog

Like every REST resource, this domain's resources send [lifecycle events](../../blueprint-core/docs/conventions/events.md#lifecycle-events) when written: `document-management.document.created` and `.updated`, `document-management.document_type.created` and `.deleted`, and `document-management.document_link.created`. The build also generates `document-management.document.deleted`: it reads `DELETE /documents/{documentId}/metadata/{domain}`, whose responses are a `Document`, as deleting a Document, so removing a domain's metadata sends it even though the document itself remains. The reference mock's upload handler sends `document.created` with data `{ documentId, latestVersionId }`.

`document-management.document_version.created` is declared in [`document-management-asyncapi.yaml`](../src/domains/document-management/document-management-asyncapi.yaml). Its subject is the document version ID, and its `data` has `documentId` and `documentVersionId`. Intake subscribes to it, reading `data.metadata.intake.verificationId` to satisfy a pending Verification.

**The contract and the reference mock disagree:** the mock never sends `document_version.created`. A first upload sends only `document.created`, and a new version sends `document-management.document-version.uploaded` with `{ documentId, versionId, versionNumber }`. Neither carries `metadata`, which the declared event doesn't have either. So Intake's reaction doesn't fire on a real upload.

The rest of the catalog is planned.

| Event | Why it's needed | Trigger | Consumers |
|---|---|---|---|
| `document-management.document_version.created` (declared; not sent by the mock) | Notifies that a file is available, so consumers can update obligation status | First version via `POST /documents`; later versions via `POST /documents/{documentId}/document-versions` | Intake subscribes (update the matching Verification). Planned: Workflow (caseworker review task) |
| `document-management.document.created` (built) | Notifies that a document record is established with its first version, so consumers can correlate the new document ID with their own context | `POST /documents` | None yet. Planned: case management, intake |
| `document-management.document_version.accessed` (planned) | Supports HIPAA access audit (45 CFR § 164.312); records who accessed which version and when regardless of delivery mode | `GET /document-versions/{documentVersionId}/content` | Compliance reporting, audit |
| `document-management.document.retained` (planned) | Notifies that a document has entered the retention period | `active → retained` | Case management, reporting |
| `document-management.document.pending_disposition` (planned) | Notifies that the retention deadline has elapsed and the document is awaiting disposition review; drives the records manager review queue | `retentionDeadline` reached | Records management UI, reporting |
| `document-management.document.destroyed` (planned) | Supports the destruction certificate; lets consumers clean up references to the destroyed document | Disposition approved | Compliance reporting, case management |
| `document-management.document.legal_hold_placed` (planned) | Notifies that a document is under legal hold and will not advance through the retention lifecycle | `legalHold` set to `true` | Legal, compliance, case management |
| `document-management.document.legal_hold_released` (planned) | Notifies that the legal hold has been lifted | `legalHold` set to `false` | Legal, compliance, case management |

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `document-management-openapi.yaml` |
| Event schemas | `document-management-asyncapi.yaml` |
| Document type configuration | `document-management-config.yaml` (validated by `document-management-config-schema.yaml`) |
| State machine | Planned |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Two-level document model](decisions/document-management-0001-two-level-document-model.md) | `Document` + `DocumentVersion` rather than a flat file entity. |
| 2 | [Context pass-through model](decisions/document-management-0002-context-pass-through-model.md) | Opaque `metadata` field stores and echoes correlation IDs without interpretation. |
| 3 | [Document-subject association model](decisions/document-management-0003-document-subject-association-model.md) | `DocumentLink`, a junction entity (a record whose only job is to connect two others), with `closedAt` for cross-program reuse and retention management. |
| 4 | [DocumentType as config-managed resource](decisions/document-management-0004-documenttype-as-config-managed-resource.md) | Per-type retention configuration, seeded from config with `source: system`. |
| 5 | [Legal hold modeling](decisions/document-management-0005-legal-hold-modeling.md) | `legalHold` boolean is independent of the lifecycle — consistent with major records management vendors. |
| 6 | [File retrieval model](decisions/document-management-0006-file-retrieval-model.md) | Both proxy delivery (the API streams the file itself) and redirect delivery (the API sends the client to a time-limited storage URL) are documented; proxy is the default. |
| 7 | [Duplicate detection](decisions/document-management-0007-duplicate-detection.md) | Store `contentHash` on DocumentVersion; no response behavior in baseline. |
| 8 | [Virus scanning model](decisions/document-management-0008-virus-scanning-model.md) | Synchronous blocking by default — upload returns 422 if scan rejects. |
| 9 | [Document creation model](decisions/document-management-0009-document-creation-model.md) | Document and first version are created atomically; upload is the creation event. |
| 10 | [Retention trigger evaluation model](decisions/document-management-0010-retention-trigger-evaluation-model.md) | `retentionTrigger` stored as data on DocumentType; a state machine evaluates it generically (planned). |
| 11 | [Destruction scope and metadata retention](decisions/document-management-0011-destruction-scope-and-metadata-retention.md) | Document and DocumentVersion records retained in `destroyed` state after destruction; content inaccessible via API. |
| 12 | [Metadata mutability and update model](decisions/document-management-0012-metadata-mutability-and-update-model.md) | Metadata is mutable via namespace-level PUT/DELETE endpoints; each domain owns its sub-object; no operation touches another caller's namespace. |

---

## Customization

### Baseline constraints

Elements with external compliance or structural dependencies:

| Element | Reason | Decision |
|---|---|---|
| Two-level `Document` + `DocumentVersion` structure | Removing it requires redesigning versioning and cross-program reuse | [Decision 1](decisions/document-management-0001-two-level-document-model.md) |
| `Document.lifecycleState` | The records management lifecycle itself; removing it collapses the retention and disposition system | [Decision 5](decisions/document-management-0005-legal-hold-modeling.md) |
| `Document.legalHold` | The hold flag DoD 5015.2 describes; renaming is acceptable | [Decision 5](decisions/document-management-0005-legal-hold-modeling.md) |
| `Document.documentTypeId` | Anchor for per-type retention rules; without it the retention system has no basis for computing deadlines | [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md) |
| `Document.retentionDeadline` | Stores the computed deadline so the document can advance to `pending_disposition` automatically; removing it requires an alternative mechanism | [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md) |
| `Document.dispositionApprovedBy` / `dispositionApprovedAt` | The destruction certificate's who and when, modeled on DoD 5015.2 | [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md) |
| `DocumentVersion.uploadedById` | Who uploaded each version, a fact about the document; helps chain of custody under HIPAA audit controls (45 CFR § 164.312) | — |
| `DocumentVersion.createdAt` | Authoritative upload timestamp; the domain cannot rely on storage backend metadata for this | — |
| `DocumentLink.closedAt` | The trigger event timestamp for closure-based retention; removing it breaks `case_closure` and `application_denial` retention triggers | [Decision 3](decisions/document-management-0003-document-subject-association-model.md) |
| `DocumentLink.linkedBy` | Who created each document-subject association, part of the document's evidence record; helps chain of custody under HIPAA audit controls (45 CFR § 164.312) | — |

### Document types

See [Decision 4](decisions/document-management-0004-documenttype-as-config-managed-resource.md) for why document types are config-managed rather than hardcoded. States configure baseline document types with an [overlay](../../blueprint-core/docs/guides/overlay-guide.md) on `document-management-config.yaml`. Each type specifies `retentionYears` and `retentionTrigger`. States with longer retention requirements (e.g., Medicaid estate recovery) set an appropriate `retentionYears` value or use `document_date` as the trigger for documents without a clear closure event. States can also create document types at runtime with `POST /document-types`; those are marked `source: user` and can be deleted, unlike config-seeded types.

### Entity fields

States can add fields to Document, DocumentVersion, DocumentType, and DocumentLink via [overlay](../../blueprint-core/docs/guides/overlay-guide.md).

### File retrieval delivery mode

The content endpoint's baseline in the contract is proxy delivery (`200` with streamed bytes); the reference mock returns a JSON description of the version, not bytes. The spec also documents redirect delivery (`302` to a signed storage URL), so clients handle either without contract changes. The spec says states switch to redirect by setting `x-content-delivery: redirect` on `GET /document-versions/{documentVersionId}/content` via overlay; that extension is a documented intent only — no code reads it yet, so switching is planned. See [Decision 6](decisions/document-management-0006-file-retrieval-model.md) for the trade-off analysis.

### State machine

Once the document state machine exists, states will be able to extend the lifecycle via [overlay](../../blueprint-core/docs/guides/overlay-guide.md) — adding custom states, transitions, or guards.

### Version restore

Not in the baseline: uploading a new version covers the core use case. A state that needs explicit restore semantics could add an endpoint that copies a prior version's content into a new version.

### Virus scanning — async quarantine

See [Decision 8](decisions/document-management-0008-virus-scanning-model.md) for why the baseline chose synchronous blocking: an [adapter](../../blueprint-core/docs/patterns/adapter.md) would scan on upload, and the contract returns `422` with `file_rejected_by_virus_scan` when it rejects a file. A state that prefers async scanning could add a scan status to `DocumentVersion` and keep content inaccessible until a background scan clears it.

### E-signature

States integrating a signing service store the completed signed document as a new `DocumentVersion` upload. Signature context (envelope ID, signer, signed-at time) can go in `Document.metadata` under the signing integration's own namespace via `PUT /documents/{documentId}/metadata/{domain}`, or in fields added to `DocumentVersion` via an overlay when it must be queryable.

### Chunked upload

The upload contract is a single POST. Resumable or chunked upload is a storage adapter concern; a state that needs it in the API could add a separate upload-session flow that ends by creating a `DocumentVersion` the normal way.

### Duplicate detection

`contentHash` is stored on every version but the baseline enforces nothing. See [Decision 7](decisions/document-management-0007-duplicate-detection.md) for why the baseline chose passive detection. A state could build on it with a non-blocking warning on upload or an opt-in rejection with `409`.

## Out of scope

Adjacent concerns a reader might assume this domain owns, but that are not document management capabilities:

| Capability | Domain | Notes |
|---|---|---|
| Verification sufficiency decisions | Intake | Whether a document satisfies a verification obligation is an Intake concern |
| Eligibility determination | Eligibility | Document content does not feed directly into eligibility logic |
| Caseworker review workflow | Workflow | Creating and routing review tasks in response to document uploads |
| Case file assembly | Case management | Organizing documents into a case record view |

## Capability coverage

### Document creation and versioning

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document creation with metadata | All major platforms | **Built** — `POST /documents` |
| Version history (immutable per upload) | All major platforms | **Built** — `POST /documents/{documentId}/document-versions` |
| Version restore | Enterprise ECM (Documentum, FileNet) | **Not in scope** — covered by uploading a new version; see [Customization — Version restore](#version-restore) |
| Bulk document import | Enterprise ECM (FileNet, OnBase, OpenText) for ongoing scanning workflows | **Planned** |
| Concurrent edit locking | Documentum, FileNet, OnBase | **Not in scope** — documents are immutable per upload; no in-place editing model |
| Metadata namespace management (add/remove after creation) | Box (Metadata API), Google Drive (file properties) | **Built** — `PUT`/`DELETE /documents/{documentId}/metadata/{domain}`; see [Decision 12](decisions/document-management-0012-metadata-mutability-and-update-model.md) |

### Cross-program reuse

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document sharing across subjects | Laserfiche, FileNet IER, OnBase | **Built** — DocumentLink |
| Duplicate detection | M-Files, OpenText | **Built** (passive) — `contentHash` on DocumentVersion. See [Decision 7](decisions/document-management-0007-duplicate-detection.md) and [Customization — Duplicate detection](#duplicate-detection). |

### Records management

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Per-type retention scheduling | OnBase, Laserfiche, OpenText | **Partly built** — `DocumentType.retentionYears` / `retentionTrigger` are defined; applying them is planned |
| Legal hold | All DoD 5015.2 platforms | **Partly built** — `legalHold` field exists; setting it and its effect are planned |
| Disposition approval (per document) | DoD 5015.2 requirement | **Planned** — `POST /documents/{documentId}/approve-disposition` |
| Bulk disposition approval | Laserfiche, OnBase batch review | **Planned** |
| Destruction audit | DoD 5015.2 requirement | **Planned** — via events |

### Access and audit

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document access audit trail | HIPAA, DoD 5015.2 | **Planned** — event on content request |
| Role-based access control | All major platforms | **Not in scope** — identity-access domain |
| Document-level ACLs (access control lists: who may see each document) | Enterprise ECM | **Planned** — depends on the identity-access principal model |

### File delivery

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Proxied download (secure default) | Government deployments | **Defined** — `GET /document-versions/{documentVersionId}/content` returns `200` with the bytes; the reference mock returns metadata only |
| Redirect to signed URL (performance opt-in) | Box, S3-backed ECM | **Planned** — the `302` response is documented; see [Customization — File retrieval delivery mode](#file-retrieval-delivery-mode) |
| Chunked / resumable upload | S3 multipart, Azure Blob | **Adapter layer** — the upload endpoint contract stays a single POST; see [Customization — Chunked upload](#chunked-upload) |
| Virus scanning / malware detection | Enterprise ECM upload pipelines | **Adapter layer** — an adapter would scan; the contract defines `422 file_rejected_by_virus_scan`; see [Decision 8](decisions/document-management-0008-virus-scanning-model.md) and [Customization — Virus scanning](#virus-scanning--async-quarantine) |
| E-signature | DocuSign, Adobe Sign integrations in ECM | **Adapter layer** — the signed document is stored as a normal version upload; see [Customization — E-signature](#e-signature) |

### Integration

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Event emission on upload | Box, SharePoint/Graph, modern ECM | **Declared, not sent** — `document-management.document_version.created` is declared; the reference mock sends `document-version.uploaded` instead |
| Event emission on document creation | Modern ECM | **Built** — `document-management.document.created` (lifecycle event) |
| OCR / content extraction | OpenText, FileNet, OnBase | **Adapter layer** — text extraction on upload is a storage adapter concern; extracted content feeds the search domain |
| Full-text search | OpenText, FileNet, OnBase | **Not in scope** — search domain |

## References

- 7 CFR § 272.1(f) — SNAP records retention
- 42 CFR § 433.36 — Medicaid estate recovery
- 45 CFR § 164.312 — HIPAA technical safeguards
- DoD 5015.2 — Design Criteria Standard for Electronic Records Management Software Applications
- ISO 15489:2016 — Information and documentation — Records management
- [Intake domain architecture](intake-architecture.md)
- [Case management domain architecture](case-management-architecture.md)
- [Config-managed resources](../../blueprint-core/docs/conventions/resources.md#config-managed-resources)
- [x- extensions conventions](../../blueprint-core/docs/conventions/extensions.md)
