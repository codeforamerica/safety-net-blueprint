---
description: "Opaque `metadata` field stores and echoes correlation IDs without interpretation."
status: accepted
---

# Context pass-through model

## Context and Problem Statement

How to pass "this document is for application X" along to the systems that need to act on it, without the document store needing to know what applications, cases, or other program records are.

## Decision Drivers

- When a document is uploaded, downstream systems need to know what it is for. Intake must identify which verification obligation the upload satisfies; workflow must know which case or application to route a review task against; HIPAA access audit events (45 CFR § 164.312) must record business context alongside the access. Without correlation data on the document, the `document-management.document_version.created` event is context-free — consumers have no way to act on it without a separate lookup that requires them to understand document management internals.
- Documents are submitted in the context of a verification obligation, a case task, or a direct caseworker upload. Document management should not need to know the business meaning of each context — typed FK fields for `verificationId`, `taskId`, etc. would create tight coupling to other domains and break when new contexts are added.
- Box, Dropbox, and SharePoint all support opaque metadata bags on file objects; Documentum uses aspect metadata. None require the document management service itself to understand the business context of what is stored.
- The correlation pass-through pattern is established in event-driven architectures: a service stores the context it was given and echoes it in events, allowing the originating domain to correlate without imposing semantic requirements on the storage layer.
- Keys within `metadata` are structured as nested objects per domain namespace (`{ "intake": { "verificationId": "..." }, "workflow": { "taskId": "..." } }`) rather than flat dot-notation keys (`"intake.verificationId"`). Flat dot-notation keys don't read as paths in CEL, where a dot selects a field — `item.metadata.intake.verificationId` traverses into a nested object, but a flat key named `"intake.verificationId"` would need `item.metadata["intake.verificationId"]`. This also maps naturally to the namespace-level mutation endpoints in Decision 12.

## Considered Options

- **(A)** Domain-aware — typed FK fields (`verificationId`, `taskId`) on Document
- **(B)** ✓ Context pass-through — `metadata` is an opaque JSON object structured as nested objects per domain namespace; document management stores and echoes the current state of `metadata` in events without interpreting it. See [Decision 12](document-management-0012-metadata-mutability-and-update-model.md) for how namespaces are managed after creation.

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
