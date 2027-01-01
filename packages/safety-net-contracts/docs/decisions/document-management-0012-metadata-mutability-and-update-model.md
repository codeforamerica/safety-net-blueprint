---
description: "Metadata is mutable via namespace-level PUT/DELETE endpoints; each domain owns its sub-object; no operation touches another caller's namespace."
status: accepted
---

# Metadata mutability and update model

## Context and Problem Statement

Whether the `metadata` correlation context on a Document can be updated after the document is created, and if so, how to structure updates so multiple callers can each manage their own keys without overwriting each other.

## Decision Drivers

- Box, Google Drive, SharePoint, Salesforce, and IBM FileNet all make document metadata mutable after creation. Write-once is not an industry pattern.
- Multiple systems may attach correlation context to the same document at different points — intake at upload time, a signing service when an e-signature workflow completes, workflow when it assigns a review task. All need to store their own context without knowing what other callers have set.
- A PATCH that replaces the entire `metadata` JSON object risks overwriting another caller's namespace. Merge semantics prevent this but cannot be enforced by the contract — they are a server convention a client can violate.
- Because `metadata` is structured as nested objects per domain namespace (see Decision 2), the natural mutation unit is the namespace sub-object, not the individual key. Namespace-level endpoints (`PUT /documents/{documentId}/metadata/{domain}` and `DELETE /documents/{documentId}/metadata/{domain}`) replace or remove one caller's entire sub-object atomically. No operation touches another caller's namespace, so the contract makes cross-caller overwrite structurally impossible.
- Using the domain name as the path parameter avoids URL encoding issues that arise with slash-separated or dot-notation flat keys. `{domain}` is an enum from the shared `Domain` component in `components/common.yaml`, providing a fixed set of valid namespace names. Box uses a similar `templateKey` path parameter for the same purpose.

## Considered Options

- **(A)** Write-once at creation — `metadata` is set on POST and cannot be updated; prevents overwrite but rules out post-upload correlation context
- **(B)** ✓ Mutable via namespace-level endpoints — `PUT /documents/{documentId}/metadata/{domain}` replaces the caller's entire namespace sub-object; `DELETE /documents/{documentId}/metadata/{domain}` removes it; `{domain}` is an enum from the shared `Domain` component; `metadata` is not included in the Document PATCH schema
- **(C)** Mutable via merge PATCH — PATCH body is a partial JSON object; server merges at key level; overwrite prevention depends on server implementation, not contract structure

## Decision Outcome

Chosen option: B.

## More Information

**Customization:** States that need per-key access controls within a namespace can add those constraints via overlay on the metadata endpoints.

From [document-management-architecture](../document-management-architecture.md).
