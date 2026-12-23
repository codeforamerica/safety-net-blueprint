---
description: "Uploaded files and their metadata: receipt, versions, storage and retention."
---

# Document Management Domain

This document covers the design of the document management domain in the Safety Net Blueprint. Vendor comparisons draw on Gartner Magic Quadrant leaders for content services — Microsoft SharePoint/Purview, OpenText (including Documentum), Hyland OnBase, IBM FileNet/IER, Laserfiche, M-Files, and Box — along with case management platforms IBM Cúram and Salesforce Government Cloud. Records management standards referenced include ISO 15489:2016 and DoD 5015.2.

## Overview

The document management domain is the central store for uploaded files and their metadata across all safety net programs. It manages the physical receipt, versioning, storage, and records lifecycle of documents submitted as evidence — pay stubs, citizenship certificates, utility bills, lease agreements, and similar verification materials. It produces events that other parts of the system use to track whether a required document has been received, but it does not determine whether a document is sufficient, accurate, or satisfies any program requirement — those determinations belong to the domains that manage those assessments.

## What happens during document management

1. A document is uploaded, creating a record with a type and title alongside its first version. See [Decision 9](decisions/document-management-0009-document-creation-model.md).
2. If a document needs to be replaced or corrected, a new version is uploaded. Each upload produces a new version record; previous versions are preserved.
3. A document may be linked to any number of program records — applications, cases, appeals, and others — enabling the same document to serve multiple programs without duplication.
4. When the retention trigger condition is met — determined by the document type — the document's retention period begins. Federal regulations set minimum periods that documents must be kept after the triggering event before they are eligible for destruction (7 CFR § 272.1(f), 45 CFR § 164.530(j)).
5. At the end of the retention period, the document enters review for disposition.
6. Documents under legal hold are excluded from disposition regardless of retention status.
7. Eligible documents are destroyed according to the disposition decision.

## Regulatory requirements

### Retention periods

| Program | Minimum retention | Citation | Notes |
|---|---|---|---|
| SNAP | 3 years from program year close | 7 CFR § 272.1(f) | Federal floor; states may require longer |
| Medicaid | 6 years from date of service | 45 CFR § 164.530(j) | HIPAA medical records floor |
| Medicaid estate recovery | Indefinite | 42 CFR § 433.36 | Hold until estate claim is resolved |

### HIPAA requirements

Documents containing protected health information — common in Medicaid, CHIP, and long-term care applications — must meet HIPAA technical safeguard requirements for access controls, audit controls, and integrity (45 CFR § 164.312). The document management domain provides the audit trail and access event record; encryption at rest and in transit is handled by the storage layer.

### Records management standards

ISO 15489:2016 defines the properties of trustworthy records (authenticity, reliability, integrity, usability) and is the international guidance standard for records management programs. It is not a certifiable standard. DoD 5015.2 is the operative certification standard for US government records management systems — it requires the active → retained → pending_disposition → destroyed lifecycle, disposition workflows, and legal hold controls. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).

## Entity model

### Document

The core record representing a document across all its versions. It holds the document's identity, type, and the correlation context callers have attached; the actual file content is stored in DocumentVersion records. See [Decision 1](decisions/document-management-0001-two-level-document-model.md) for why a two-level model is used.

Key fields:
- `id` — UUID
- `documentTypeId` — links to the DocumentType for this document; determines the retention period and which event starts the retention clock
- `title` — human-readable label set by the uploading caller (e.g., "John Smith — Pay Stub March 2026"), distinct from the upload filename; standard across Salesforce ContentDocument, FileNet DocumentTitle, M-Files Name/Title, and SharePoint Title column
- `documentDate` — optional ISO date representing the document's own date (e.g., the date printed on a pay stub or bank statement); set by the uploading caller; required when `DocumentType.retentionTrigger = document_date`; distinct from `DocumentVersion.createdAt`, which is the upload timestamp
- `metadata` — a JSON object that callers use to pass correlation context (e.g., an application ID, a verification reference, an e-signature envelope ID); stored and echoed in events without interpretation, so downstream systems can correlate the document with their own records without querying this domain; structured as nested objects keyed by domain name (`{ "intake": { "verificationId": "..." } }`) so each caller manages its own namespace without overwriting another's context. See [Decision 2](decisions/document-management-0002-context-pass-through-model.md) and [Decision 12](decisions/document-management-0012-metadata-mutability-and-update-model.md).
- `lifecycleState` — where the document is in its records management lifecycle; determines whether the document is accessible, whether retention rules apply, and whether it is eligible for disposition; required by DoD 5015.2. See [Document lifecycle](#document-lifecycle).
- `legalHold` — true/false flag, independent of lifecycle state; prevents the document from advancing to disposition until the hold is lifted, regardless of where it is in the retention schedule; required by DoD 5015.2 and implemented the same way on all major compliant platforms. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).
- `latestVersionId` — links to the most recent DocumentVersion; provides a single authoritative pointer to the current file so consumers do not need to sort version history to find it. See [Decision 1](decisions/document-management-0001-two-level-document-model.md).
- `retentionDeadline` — the date when the retention period ends, computed when the document enters `retained` state as the trigger event timestamp plus `DocumentType.retentionYears`; the trigger timestamp varies by `DocumentType.retentionTrigger` (see [Document lifecycle](#document-lifecycle) for details); stored so the system can automatically advance the document to `pending_disposition` when the deadline passes without requiring a manual check; null until the document enters `retained` state
- `dispositionApprovedBy` — identity of the records manager who authorized destruction; required by DoD 5015.2 for the destruction certificate; null until the document enters `destroyed` state. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).
- `dispositionApprovedAt` — when destruction was authorized; the definitive date for the destruction certificate, distinct from `updatedAt` which is a generic last-modified timestamp; null until the document enters `destroyed` state. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).

All major ECM platforms have an equivalent "document object" concept: SharePoint SPFile parent, Box File, Salesforce ContentDocument, Documentum SysObject, FileNet document class, Laserfiche entry.

### DocumentVersion

An immutable record of a specific file upload. Each upload creates a new version; previous versions are preserved so caseworkers can see which file was current at any point in time and auditors can verify which version was reviewed at a benefits determination (7 CFR § 272.1, 45 CFR § 164.312). The file bytes are stored in the storage backend.

Key fields:
- `id` — UUID
- `documentId` — links to the parent Document; ties this version to its document record so all versions of the same document are accessible together
- `versionNumber` — sequential integer assigned on creation; enables ordering and audit references (e.g., "version reviewed at determination was v2"); all major ECM platforms track an equivalent sequence number
- `fileName` — original filename as uploaded; distinct from `Document.title`, which is the caseworker-assigned label; needed for download and display
- `mimeType` — MIME type of the uploaded file; required to set the correct `Content-Type` header on delivery and to gate accepted file types
- `sizeBytes` — file size in bytes; supports storage quota management and upload validation
- `uploadedById` — identity of the uploader; required by HIPAA (45 CFR § 164.312) for access audit and by DoD 5015.2 for records chain of custody
- `createdAt` — upload timestamp; the authoritative record of when the file was received, independent of storage backend metadata
- `contentHash` — SHA-256 hash of the file bytes; computed on upload. See [Decision 7](decisions/document-management-0007-duplicate-detection.md).

See [Decision 1](decisions/document-management-0001-two-level-document-model.md). All major ECM platforms have an equivalent versioning concept: SharePoint SPFile versions, Box FileVersion, Salesforce ContentVersion, Documentum version labels, FileNet version series, Laserfiche version entry.

### DocumentType

Defines the category and retention rules for a class of documents (e.g., "proof of income — SNAP", "birth certificate", "lease agreement"). Determines how long documents of that type must be kept and what event starts the retention clock. Baseline types are loaded from a configuration file; states add program-specific types via the API. See [Decision 4](decisions/document-management-0004-documenttype-as-config-managed-resource.md).

Key fields:
- `id` — UUID
- `name` — human-readable label
- `source` — `system` (loaded from the baseline configuration, cannot be deleted via API) or `user` (created by states via the API); distinguishes baseline types from state-added types so only user-created types can be deleted. See [Decision 4](decisions/document-management-0004-documenttype-as-config-managed-resource.md).
- `retentionYears` — configurable retention period; federal floor is 3 years (7 CFR § 272.1(f)); Medicaid-related types may require 6+ years (45 CFR § 164.530(j)); per-type configuration follows the Laserfiche and OnBase record series model
- `retentionTrigger` — the event that starts the retention clock for this document type (e.g., `case_closure`, `application_denial`, `document_date`, `submission_date`); different document types have different regulatory anchors — a pay stub's retention period starts when the case closes, while a document with a specific date on its face may start from that date; determines which timestamp is used to compute `retentionDeadline`; `document_date` requires `Document.documentDate` to be set at upload time. See [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md).

### DocumentLink

Records that a document is associated with an application, case, or other subject. Enables cross-program reuse — a single document can satisfy obligations for multiple programs without being copied — and tracks when each subject closes so the retention clock starts at the right time. See [Decision 3](decisions/document-management-0003-document-subject-association-model.md).

Key fields:
- `id` — UUID
- `documentId` — links to the Document this association belongs to
- `subjectType` — identifies what kind of record this document is linked to (e.g., `application`, `case`); used together with `subjectId` to locate the linked record and detect when it closes for closure-based retention triggers; states add program-specific values via overlay (e.g., `appeal`, `redetermination`, `member`)
- `subjectId` — ID of the linked record; the type of record it belongs to is identified by `subjectType`
- `linkedBy` — identity of who created the link; audit trail for document association (required for HIPAA chain-of-custody)
- `createdAt`
- `closedAt` — null while the subject is open; set when the subject closes; used as the trigger event timestamp for `case_closure` and `application_denial` retention triggers; for documents linked to multiple subjects, the latest `closedAt` across all links is used

## Document lifecycle

### States

| State | Description | SLA clock |
|---|---|---|
| `active` | Document is in active use and available for access | — |
| `retained` | Retention trigger has fired; the document is past active use but must be kept for the full retention period before it can be reviewed for destruction — the minimum period is set by federal regulation | Running from trigger event per `DocumentType.retentionTrigger` |
| `pending_disposition` | Retention period has elapsed; the document is held for a records manager to approve or defer destruction — DoD 5015.2 requires this review step before destruction | — |
| `destroyed` | Document has been disposed of; file content is no longer accessible, but the record stays so there is permanent proof of what was destroyed, when, and who authorized it — federal records law requires this evidence to survive the destruction itself. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md). | — |

### Key transitions

- **upload → active** — document and first version created in a single step on upload; document is active immediately. See [Decision 9](decisions/document-management-0009-document-creation-model.md).
- **retention trigger fires → retained** — for `case_closure` and `application_denial` triggers: all linked `DocumentLink.closedAt` values are set; for `document_date` and `submission_date` triggers: the configured condition is met; retention clock starts. See [Decision 3](decisions/document-management-0003-document-subject-association-model.md).
- **retention period elapsed → pending_disposition** — when `retentionDeadline` is reached and `legalHold` is false, the system automatically moves the document to `pending_disposition`; documents on legal hold remain in `retained` until the hold is lifted
- **disposition approved → destroyed** — a records manager approves disposition via the API; the Document record transitions to `destroyed` and `dispositionApprovedBy` / `dispositionApprovedAt` are set; version metadata is retained as the required audit record of destruction but file content is no longer accessible; physical deletion of file bytes from storage is handled by the storage layer. See [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md).
- **legalHold = true** — blocks advancement from `active` or `retained` regardless of retention schedule; document stays in its current state until hold is lifted. See [Decision 5](decisions/document-management-0005-legal-hold-modeling.md).

## SLA and deadline management

Retention deadlines are date-based regulatory requirements, not performance targets. `DocumentType.retentionTrigger` determines when the clock starts and which timestamp anchors the deadline; `DocumentType.retentionYears` defines the period. See [Document lifecycle](#document-lifecycle) for trigger-specific details.

When `retentionDeadline` is reached and `legalHold` is false, the system automatically advances the document to `pending_disposition`. `retentionDeadline` is computed and stored on the Document when it enters `retained` state so the advancement can happen without a manual check.

There are no inbound deadlines for upload or retrieval — performance targets are handled by the storage layer.

## Domain events

### Event types

The document management domain emits events across four categories: document and version lifecycle, records management lifecycle, access audit, and legal hold. All events carry the document's opaque correlation metadata, enabling consumers to correlate without knowing the document management internals.

### Event catalog

| Event | Why it's needed | Trigger | Primary consumers |
|---|---|---|---|
| `document-management.document.created` | Notifies that a document record is established with its first version; allows consumers to correlate the new document ID with their own context | Document created via `POST /documents` | Case management, intake |
| `document-management.document_version.created` | Notifies that a file is available; carries correlation metadata back to the submitting caller so consumers can update obligation status or route review work | First version via `POST /documents`; subsequent versions via `POST /documents/{documentId}/document-versions` | Intake (rules engine updates matching Verification record), workflow (triggers caseworker review task) |
| `document-management.document_version.accessed` | Required by HIPAA (45 CFR § 164.312) for access audit; records who accessed which version and when regardless of delivery mode | Content endpoint called via `GET /document-versions/{documentVersionId}/content` | Compliance reporting, audit |
| `document-management.document.retained` | Notifies that a document has entered the retention period; allows consumers to update case or application records to reflect the document is no longer in active use | Retention trigger fires; `active → retained` transition | Case management, reporting |
| `document-management.document.pending_disposition` | Notifies that the retention deadline has elapsed and the document is awaiting disposition review; drives records manager notification and review queue | Timer transition fires at `retentionDeadline` | Records management UI, reporting |
| `document-management.document.destroyed` | Required for DoD 5015.2 destruction certificate and compliance reporting; allows consumers to clean up any references to the destroyed document | `POST /documents/{documentId}/approve-disposition` | Compliance reporting, case management |
| `document-management.document.legal_hold_placed` | Notifies that a document has been placed under legal hold and will not advance through the retention lifecycle; standard in all DoD 5015.2 compliant platforms | `legalHold` set to `true` | Legal, compliance, case management |
| `document-management.document.legal_hold_released` | Notifies that the legal hold has been lifted; document may now resume normal retention lifecycle | `legalHold` set to `false` | Legal, compliance, case management |

## Contract artifacts

| Artifact | File |
|---|---|
| OpenAPI spec | `document-management-openapi.yaml` |
| State machine | `document-management-state-machine.yaml` |
| Document type configuration | `document-management-config.yaml` |

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Two-level document model](decisions/document-management-0001-two-level-document-model.md) | `Document` + `DocumentVersion` rather than a flat file entity. |
| 2 | [Context pass-through model](decisions/document-management-0002-context-pass-through-model.md) | Opaque `metadata` field stores and echoes correlation IDs without interpretation. |
| 3 | [Document-subject association model](decisions/document-management-0003-document-subject-association-model.md) | `DocumentLink` junction entity with `closedAt` for cross-program reuse and retention management. |
| 4 | [DocumentType as config-managed resource](decisions/document-management-0004-documenttype-as-config-managed-resource.md) | Per-type retention configuration using the `config_managed_resources` pattern. |
| 5 | [Legal hold modeling](decisions/document-management-0005-legal-hold-modeling.md) | `legalHold` boolean is orthogonal to the lifecycle — consistent with all major records management vendors. |
| 6 | [File retrieval model](decisions/document-management-0006-file-retrieval-model.md) | Both proxy and redirect responses documented; proxy is the default; states switch via overlay. |
| 7 | [Duplicate detection](decisions/document-management-0007-duplicate-detection.md) | Store `contentHash` on DocumentVersion; no response behavior in baseline. |
| 8 | [Virus scanning model](decisions/document-management-0008-virus-scanning-model.md) | Synchronous blocking by default — upload returns 422 if scan rejects. |
| 9 | [Document creation model](decisions/document-management-0009-document-creation-model.md) | Document and first version are created atomically; upload is the creation event. |
| 10 | [Retention trigger evaluation model](decisions/document-management-0010-retention-trigger-evaluation-model.md) | `retentionTrigger` stored as data on DocumentType; state machine evaluates it generically. |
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
| `Document.legalHold` | DoD 5015.2 requires a hold flag; renaming is acceptable | [Decision 5](decisions/document-management-0005-legal-hold-modeling.md) |
| `Document.documentTypeId` | Anchor for per-type retention rules; without it the retention system has no basis for computing deadlines | [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md) |
| `Document.retentionDeadline` | Stores the computed deadline so the system can automatically advance the document to `pending_disposition`; removing it requires an alternative mechanism | [Decision 10](decisions/document-management-0010-retention-trigger-evaluation-model.md) |
| `Document.dispositionApprovedBy` / `dispositionApprovedAt` | Required by DoD 5015.2 for the destruction certificate — who authorized destruction and when | [Decision 11](decisions/document-management-0011-destruction-scope-and-metadata-retention.md) |
| `DocumentVersion.uploadedById` | Required by HIPAA (45 CFR § 164.312) for chain-of-custody — who uploaded each version | — |
| `DocumentVersion.createdAt` | Authoritative upload timestamp; the domain cannot rely on storage backend metadata for this | — |
| `DocumentLink.closedAt` | The trigger event timestamp for closure-based retention; removing it breaks `case_closure` and `application_denial` retention triggers | [Decision 3](decisions/document-management-0003-document-subject-association-model.md) |
| `DocumentLink.linkedBy` | Required by HIPAA (45 CFR § 164.312) for chain-of-custody — who created each document-subject association | — |

### Document types

See [Decision 4](decisions/document-management-0004-documenttype-as-config-managed-resource.md) for why document types are config-managed rather than hardcoded. States configure baseline document types in a `document-management-config.yaml` deployment artifact. Each type specifies `retentionYears` and `retentionTrigger`. States with longer retention requirements (e.g., Medicaid estate recovery) set an appropriate `retentionYears` value or use `document_date` as the trigger for documents without a clear closure event. States can also create additional document types at runtime via the API; runtime-created types are marked `source: user` and can be deleted, unlike config-seeded types.

### Entity fields

States can add fields to Document, DocumentVersion, DocumentType, and DocumentLink via overlay.

### File retrieval delivery mode

The content endpoint defaults to proxy delivery (`200` with streamed bytes). States switch to redirect delivery (`302` to a signed storage URL) by adding an overlay that sets `x-content-delivery: redirect` on the `GET /document-versions/{documentVersionId}/content` operation. Both response shapes are already documented in the OpenAPI spec, so clients handle either without contract changes. See [Decision 6](decisions/document-management-0006-file-retrieval-model.md) for the full trade-off analysis.

### State machine

States can extend the document lifecycle via overlay — adding custom states, transitions, or guards.

### Version restore

States that need explicit restore semantics can add a `POST /documents/{documentId}/restore-version` endpoint. One approach: create a new `DocumentVersion` copying the target version's file content, update `Document.latestVersionId`, and emit a version-uploaded event. A `restoredFromVersionId` field on `DocumentVersion` can optionally preserve the audit trail context.

### Virus scanning — async quarantine

See [Decision 8](decisions/document-management-0008-virus-scanning-model.md) for why the baseline chose synchronous blocking. States that prefer async scanning (e.g., for large files or batch pipelines) could add a `scanStatus` field to `DocumentVersion` (`pending`, `clean`, `quarantined`) and make file content inaccessible while `scanStatus` is `pending` or `quarantined`. A background scan updates the status; if quarantined, a `document_version.quarantined` event fires so consumers (caseworkers, intake) know not to act on the version. Once cleared, the version becomes accessible normally.

### E-signature

States integrating a signing service (DocuSign, Adobe Sign, etc.) store the completed signed document as a new `DocumentVersion` upload. Two approaches for carrying signature metadata:

- **Pass-through** — the signing integration writes its correlation context (envelope ID, signed-at timestamp, signer identity) into `Document.metadata` under its own namespace via `PUT /documents/{documentId}/metadata/{domain}` after the signed document is uploaded. The domain stores and echoes this without interpreting it.
- **Typed fields** — states that want signature state to be queryable within the domain can add fields to `DocumentVersion` via overlay — for example `signatureStatus` (`unsigned`, `pending`, `signed`, `rejected`), `signedAt`, and `signedById`.

### Chunked upload

States that need resumable or chunked upload support can add a parallel upload session flow alongside the standard single-POST endpoint. One approach: a `POST /upload-sessions` endpoint initiates the session and returns a session ID; clients post chunks to `/upload-sessions/{uploadSessionId}/chunks`; a finalization call assembles the chunks and creates a `DocumentVersion` via the normal path. The TUS open protocol (tus.io) provides a well-established contract for this pattern if states want interoperable client support.

### Duplicate detection

`contentHash` is stored on every version but the baseline enforces nothing. See [Decision 7](decisions/document-management-0007-duplicate-detection.md) for why the baseline chose passive detection. States can build on it in two ways:

- **Non-blocking warning** — if the incoming hash matches an existing version on the same document, the upload could succeed with `201` and include a `duplicateVersionId` in the response, allowing callers to decide what to do without blocking the upload.
- **Opt-in rejection** — a `?rejectDuplicates=true` query parameter could return `409 Conflict` with the matching `duplicateVersionId` when a hash collision is found, for workflows where strict uniqueness is needed.

## Out of scope

Adjacent concerns a reader might assume this domain owns, but that are not document management capabilities:

| Capability | Domain | Notes |
|---|---|---|
| Verification sufficiency decisions | Intake | Whether a document satisfies a verification obligation is an intake rules concern |
| Eligibility determination | Eligibility | Document content does not feed directly into eligibility logic |
| Caseworker review workflow | Workflow | Creating and routing review tasks in response to document uploads |
| Case file assembly | Case management | Organizing documents into a case record view |

## Capability coverage

### Document creation and versioning

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document creation with metadata | All major platforms | **Planned** |
| Version history (immutable per upload) | All major platforms | **Planned** |
| Version restore | Enterprise ECM (Documentum, FileNet) | **Not in scope** — core use case covered by uploading a new version; see [Customization — Version restore](#version-restore) for adding explicit restore semantics |
| Bulk document import | Enterprise ECM (FileNet, OnBase, OpenText) for ongoing scanning workflows | **Planned** — see #260 |
| Concurrent edit locking | Documentum, FileNet, OnBase | **Not in scope** — documents are immutable per upload; no in-place editing model |
| Metadata namespace management (add/remove after creation) | Box (Metadata API), Google Drive (file properties) | **Planned** — namespace-level PUT/DELETE endpoints; see [Decision 12](decisions/document-management-0012-metadata-mutability-and-update-model.md) |

### Cross-program reuse

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document sharing across subjects | Laserfiche, FileNet IER, OnBase | **Planned** — DocumentLink model |
| Duplicate detection | M-Files, OpenText | **Planned** — `contentHash` on DocumentVersion. See [Decision 7](decisions/document-management-0007-duplicate-detection.md) and [Customization — Duplicate detection](#duplicate-detection). |

### Records management

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Per-type retention scheduling | OnBase, Laserfiche, OpenText | **Planned** — DocumentType.retentionYears / retentionTrigger |
| Legal hold | All DoD 5015.2 platforms | **Planned** — legalHold boolean |
| Disposition approval (per document) | DoD 5015.2 requirement | **Planned** — `POST /documents/{documentId}/approve-disposition` RPC endpoint |
| Bulk disposition approval | Laserfiche, OnBase batch review | **Planned** — see #260 |
| Destruction audit | DoD 5015.2 requirement | **Planned** — via events |

### Access and audit

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Document access audit trail | HIPAA, DoD 5015.2 | **Planned** — event on content request |
| Role-based access control | All major platforms | **Not in scope** — identity-access domain |
| Document-level ACLs | Enterprise ECM | **Planned** — see #261; depends on identity-access principal model |

### File delivery

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Proxied download (secure default) | Government deployments | **Planned** |
| Redirect to signed URL (performance opt-in) | Box, S3-backed ECM | **Planned** — opt-in via overlay; see [Customization — File retrieval delivery mode](#file-retrieval-delivery-mode) |
| Chunked / resumable upload | S3 multipart, Azure Blob | **Adapter layer** — storage-specific protocol; the upload endpoint contract stays as a single POST; see [Customization — Chunked upload](#chunked-upload) |
| Virus scanning / malware detection | Enterprise ECM upload pipelines | **Adapter layer** — scanning is performed by the adapter; the contract defines the error surface (`422 file_rejected_by_virus_scan`) for when the adapter rejects a file; see [Decision 8](decisions/document-management-0008-virus-scanning-model.md) and [Customization — Virus scanning](#virus-scanning--async-quarantine) for async quarantine |
| E-signature | DocuSign, Adobe Sign integrations in ECM | **Adapter layer** — no signing integration in baseline; the completed signed document is stored as a normal version upload; see [Customization — E-signature](#e-signature) |

### Integration

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Event emission on upload | Box, SharePoint/Graph, modern ECM | **Planned** — `document-management.document_version.created` event |
| Event emission on document creation | Modern ECM | **Planned** — `document-management.document.created` event |
| OCR / content extraction | OpenText, FileNet, OnBase | **Adapter layer** — text extraction on upload is a storage adapter concern; extracted content feeds the search domain |
| Full-text search | OpenText, FileNet, OnBase | **Not in scope** — search domain |

## References

- 7 CFR § 272.1(f) — SNAP records retention
- 42 CFR § 433.36 — Medicaid estate recovery
- 42 CFR § 435.912 — Medicaid application processing
- 45 CFR § 164.312 — HIPAA technical safeguards
- 45 CFR § 164.530(j) — HIPAA medical records retention
- DoD 5015.2 — Design Criteria Standard for Electronic Records Management Software Applications
- ISO 15489:2016 — Information and documentation — Records management
- [Intake domain architecture](intake-architecture.md)
- [Case management domain architecture](case-management-architecture.md)
- [x- extensions conventions](../../blueprint-core/docs/conventions/extensions.md)
