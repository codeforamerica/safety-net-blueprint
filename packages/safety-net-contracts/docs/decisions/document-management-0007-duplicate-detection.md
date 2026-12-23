---
description: "Store `contentHash` on DocumentVersion; no response behavior in baseline."
status: accepted
---

# Duplicate detection

## Context and Problem Statement

Whether to detect when the same file is uploaded more than once, and what to do about it, given that re-uploads are common and often intentional but some states may want to flag or block them.

## Decision Drivers

- M-Files and OpenText surface duplicate content warnings at upload time; neither enforces uniqueness by default — enforcement is configurable per document type.
- In safety net programs, re-uploading the same file is common and often legitimate (caseworker retry, same pay stub for a different program). Any enforcement behavior should be state-configured, not a baseline default.
- Storing a SHA-256 hash on every version enables detection at no cost to the upload path and makes the capability available to states without a contract change.

## Considered Options

- **(A)** No detection — no hash stored; duplicate uploads not addressed
- **(B)** ✓ Passive detection — `contentHash` stored on every `DocumentVersion`; baseline enforces nothing; states add warning or rejection behavior via customization
- **(C)** Non-blocking warning — upload always succeeds; if a matching hash exists, `201` response includes `duplicateVersionId`
- **(D)** Opt-in rejection — `?rejectDuplicates=true` on upload; `409 Conflict` if hash matches an existing version

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** See [Customization — Duplicate detection](../document-management-architecture.md#duplicate-detection) for how states can implement options C or D.

From [document-management-architecture](../document-management-architecture.md).
