---
description: "Whether `intake.application.submitted` should carry member PII (name, DOB, SSN, address) needed for person matching."
status: accepted
---

# PII stays off the event bus

## Context and Problem Statement

Whether `intake.application.submitted` should carry member PII (name, DOB, SSN, address) needed for person matching.

## Decision Outcome

The event carries `memberIds` only. Client Management calls back to the Intake API with appropriate authorization to retrieve PII for matching. The event bus is lower-trust infrastructure — broader fan-out, longer retention, more consumers — and PII should only travel over direct authenticated connections to the consumer that needs it. This is consistent with how FHIR-based systems handle patient matching: the match request references a resource endpoint rather than embedding identifiers in the message.

## More Information

From [client-management-architecture](../client-management-architecture.md).
