---
description: "`Document` + `DocumentVersion` rather than a flat file entity."
status: accepted
---

# Two-level document model

## Context and Problem Statement

How to model documents given that the same file is shared across programs and agencies must be able to trace which version existed when a benefits decision was made.

## Decision Drivers

- All major ECM platforms use a two-level model: SharePoint (SPFile + version history), Box (File + FileVersion), Salesforce (ContentDocument + ContentVersion), OpenText Documentum (SysObject + version labels), IBM FileNet (document class + version series), Laserfiche (entry + version), Hyland OnBase (document type + revision). Flat models appear only in blob storage services (S3, Azure Blob) that provide no document management semantics.
- Cross-program reuse — a pay stub uploaded for SNAP also satisfying a Medicaid income verification — requires a stable document identity that persists across uploads. A flat model has no concept of "this file replaces that file."
- Regulatory audit requirements (7 CFR § 272.1, 45 CFR § 164.312) require knowing which version was reviewed at the time of a determination. A per-upload version record provides this without relying on storage metadata.
- `Document.latestVersionId` is the single source of truth for the current version, using the `x-relationship` expand pattern so consumers control how much version detail to embed inline.

## Considered Options

- **(A)** Flat file model — one entity per upload, no document concept
- **(B)** ✓ Two-level model — `Document` (logical, stable identity) + `DocumentVersion` (physical, immutable per upload)

## Decision Outcome

Chosen option: B.

## More Information

From [document-management-architecture](../document-management-architecture.md).
