---
description: "Synchronous blocking by default — upload returns 422 if scan rejects."
status: accepted
---

# Virus scanning model

## Context and Problem Statement

How virus scanning fits into the upload flow — whether a flagged file stops the upload immediately or is quarantined and reviewed afterward — given that the two approaches work very differently for users and for whoever builds the system.

## Decision Drivers

- For safety net documents (small files submitted directly by applicants and caseworkers), synchronous blocking gives immediate feedback: the upload request is short-lived enough to hold open during a scan, and the uploader knows right away to try a different file.
- Async quarantine — upload succeeds but content is inaccessible until a background scan completes — is better suited for large-file or batch pipelines where holding the HTTP connection open during scanning is not feasible. Some enterprise ECM platforms support this model for those use cases.
- Both models require a contract surface: synchronous adds a 422 error response to the upload endpoint; async adds a `scanStatus` field on `DocumentVersion` and a quarantine event.

## Considered Options

- **(A)** No contract surface — scanning is purely an adapter infrastructure concern
- **(B)** ✓ Synchronous blocking — upload returns `422 Unprocessable Entity` with error code `file_rejected_by_virus_scan` if the adapter's scanner rejects the file; no `DocumentVersion` is created
- **(C)** Async quarantine — upload succeeds; `DocumentVersion` gets a `scanStatus` field (`pending`, `clean`, `quarantined`); a background scan updates the status; file content is inaccessible while quarantined

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** See [Customization — Virus scanning — async quarantine](../document-management-architecture.md#virus-scanning--async-quarantine) for how states can implement option C.

From [document-management-architecture](../document-management-architecture.md).
