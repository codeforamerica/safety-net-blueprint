---
description: "Document and first version are created atomically; upload is the creation event."
status: accepted
---

# Document creation model

## Context and Problem Statement

Whether uploading a file and creating the document record happen in one step or two, which determines whether a document can exist without any content and how many calls it takes to create a usable document.

## Decision Drivers

- Box, SharePoint, Salesforce ContentDocument/ContentVersion, and Laserfiche all require file content at creation — a document object cannot exist without its first version. Modern ECM platforms converge on atomic creation.
- The legacy enterprise ECM model (Documentum SysObject, IBM FileNet document class) allows creating a stub document without content — useful for pre-registering documents before content arrives in batch ingest pipelines. No equivalent use case exists in safety net programs, where documents are always submitted with their content.
- Atomic creation means `active` is always a state with at least one version; no pre-active state is needed and the lifecycle is simpler.

## Considered Options

- **(A)** Separate operations — `POST /documents` creates a document record without content; a second call uploads the first version; an intermediate pre-active state is required
- **(B)** ✓ Atomic creation — `POST /documents` accepts both file bytes and document metadata; creates `Document` and first `DocumentVersion` in one operation; document is `active` immediately

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
