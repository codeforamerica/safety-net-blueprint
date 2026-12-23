---
description: "Duplicate submissions are detected by checking for an existing pending call on the same resource and service"
status: accepted
---

# Idempotency via requestingResourceId + serviceId

## Context and Problem Statement

How to prevent duplicate external service calls when a calling domain retries a submission.

## Decision Drivers

- A duplicate IEVS or SAVE query has real cost and compliance implications — external agencies may count queries against the agency's usage, and duplicate calls create redundant audit records.
- `requestingResourceId` combined with `serviceId` forms a natural semantic idempotency key: there should only ever be one active call for a given resource against a given service at a time.
- If a `pending` call already exists for the same `requestingResourceId` + `serviceId`, the duplicate submission can be detected at the Data Exchange contract layer before reaching the external service.

## Considered Options

- **(A)** No deduplication at Data Exchange — calling domains are responsible for not submitting duplicates
- **(B)** Caller-supplied idempotency key — calling domain passes an explicit key; Data Exchange deduplicates on it
- **(C) ✓** Semantic deduplication — Data Exchange checks for an existing `pending` call on the same `requestingResourceId` + `serviceId`; rejects or returns the existing call if found

## More Information

From [data-exchange-architecture](../data-exchange-architecture.md).
