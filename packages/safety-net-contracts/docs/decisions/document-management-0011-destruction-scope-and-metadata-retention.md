---
description: "Document and DocumentVersion records retained in `destroyed` state after destruction; content inaccessible via API."
status: accepted
---

# Destruction scope and metadata retention

## Context and Problem Statement

Whether a document's database record stays in `destroyed` state or is fully deleted when it is disposed of — which matters because federal regulations require a lasting, auditable record of what was destroyed and when. Physical deletion of file bytes from storage is handled by the storage layer and is not part of this decision.

## Decision Drivers

- DoD 5015.2 requires a destruction certificate: evidence of what was destroyed, when, and under which schedule. Retaining records in `destroyed` state allows the API to return document and version metadata (type, title, uploader, timestamps) as an auditable record of what existed — more reliable than an event alone, which is lost if the consumer is unavailable or the log is purged.
- HIPAA (45 CFR § 164.312) requires chain-of-custody for PHI: records of who uploaded which version and when must survive the physical deletion of file content.
- Deleting the database record means `GET /documents/{documentId}` returns `404` — consumers cannot distinguish "never existed" from "was destroyed," which breaks downstream audit queries.
- All DoD 5015.2 compliant platforms (OpenText Documentum, IBM FileNet/IER) retain the document object in a terminal state after destruction.

## Considered Options

- **(A)** Records deleted — `Document` and all `DocumentVersion` database records removed; `GET /documents/{documentId}` returns `404`; only the `document.destroyed` event serves as audit record
- **(B)** ✓ Records retained — `Document` remains in `destroyed` state; `DocumentVersion` records retained; `GET /documents/{documentId}` returns the document metadata with `lifecycleState: destroyed`; content endpoint returns an appropriate error; satisfies the DoD 5015.2 destruction certificate requirement alongside the `document.destroyed` event

## Decision Outcome

Chosen option: B.

The destruction certificate is the combination of the retained `Document` record (what was destroyed, under which schedule) and `dispositionApprovedBy` / `dispositionApprovedAt` fields stamped at destruction time (who authorized it and when) — meeting the DoD 5015.2 requirement for documented evidence of what was destroyed and by whose authority.

## More Information

From [document-management-architecture](../document-management-architecture.md).
