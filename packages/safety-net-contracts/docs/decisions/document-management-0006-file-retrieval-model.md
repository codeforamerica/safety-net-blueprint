---
description: "Both proxy and redirect responses documented; proxy is the default; states switch via overlay."
status: accepted
---

# File retrieval model

## Context and Problem Statement

Whether to expose a dedicated endpoint for file content — separate from the version metadata endpoint — and if so, whether it streams the file to the requester or redirects them to fetch it from storage. The two questions are linked: the dedicated endpoint is what makes the audit record unambiguous.

There are exactly two HTTP mechanisms for serving file bytes from a storage backend: the API server fetches the file and streams it in the response body (`200`), or the API server issues a redirect and the client fetches directly from storage (`302`). These are the only two options. The decision is which to support and which to make the default.

## Decision Drivers

- A dedicated content endpoint — separate from `GET /document-versions/{documentVersionId}` which returns JSON metadata — provides a single, unambiguous API call to log as "this file was accessed." HIPAA (45 CFR § 164.312) requires an audit record of who accessed which file and when. The alternative, a `downloadUrl` field on the version resource, loses this if the URL points directly to storage: the actual download happens outside the API and goes unobserved. Box, SharePoint, and Dropbox all use dedicated content endpoints for the same reason.
- Proxied delivery (API streams bytes): full auth enforcement on every request, storage backend not exposed to clients, download auditable at API layer. Higher server load and latency.
- Redirect delivery (302 to a time-limited storage URL): direct client-to-storage download, lower API server load. Exposes storage bucket name and cloud provider to clients. The URL can be forwarded and used within its expiry window (typically 5–15 minutes) without re-authenticating to the API.
- Box implements direct download via signed URL, logging URL issuance as the audit event. SharePoint and OnBase support both modes. Government deployments typically default to proxied for security posture.
- The audit event fires when `GET /document-versions/{documentVersionId}/content` is called regardless of response type — the authorization event is captured at API layer in both modes.
- For a blueprint targeting diverse state infrastructure (S3, Azure Blob, on-prem), delivery strategy is adapter-specific. Both response shapes should be documented so clients handle either.

| | Proxy (`200`) | Redirect (`302`) |
|---|---|---|
| Audit | API logs every download attempt | API logs URL issuance; actual download unobserved |
| Storage exposure | None | Bucket name and provider visible to client |
| Link forwarding | Not possible | Possible within expiry window |
| Performance | API is in the data path | Client downloads directly from storage |
| Default | ✓ | Opt-in via overlay |

## Considered Options

- **(A)** Proxy only
- **(B)** Redirect only
- **(C)** ✓ Contract-neutral — both `200` (binary stream) and `302` (redirect) documented as valid responses on `GET /document-versions/{documentVersionId}/content`; proxy is the default; states switch to redirect by adding `x-content-delivery: redirect` to the content operation via overlay

## Decision Outcome

Chosen option: C.

Baseline implements option C. See [Customization — File retrieval delivery mode](../document-management-architecture.md#file-retrieval-delivery-mode) for how states switch to redirect delivery.

## More Information

From [document-management-architecture](../document-management-architecture.md).
