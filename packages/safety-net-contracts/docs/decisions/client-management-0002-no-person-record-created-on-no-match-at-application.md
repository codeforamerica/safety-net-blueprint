---
description: "Whether Client Management should auto-create a person record when no match is found at submission time."
status: accepted
---

# No person record created on no-match at application time

## Context and Problem Statement

Whether Client Management should auto-create a person record when no match is found at submission time.

## Decision Outcome

No. Applying for benefits does not establish a permanent relationship with the system — the application may be withdrawn, denied, or abandoned. A person record is a long-lived, authoritative record; creating one before any outcome is determined risks polluting the system with records for people who never receive services. Person creation is deferred to a later lifecycle event where the relationship is established (e.g., case creation). When no match is found, Client Management returns `no_match` and `personId` remains null on the `ApplicationMember` record.

## More Information

From [client-management-architecture](../client-management-architecture.md).
