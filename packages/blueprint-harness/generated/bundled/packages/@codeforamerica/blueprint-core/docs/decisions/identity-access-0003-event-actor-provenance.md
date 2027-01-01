---
description: "CloudEvents Auth Context extension (`authid` + `authtype`); required for FTI events"
status: accepted
---

# Event actor provenance

## Context and Problem Statement

How domain events record the identity of who triggered them, to
satisfy audit and FTI compliance requirements.

## Decision Drivers

- The CloudEvents specification defines an official Auth Context extension (`authcontext`) with
  `authtype` (required when using the extension), `authid` (principal identifier, no PII), and
  `authclaims` (optional claims). Using the standard extension avoids defining a custom
  attribute for a problem the specification already solves.
- All major cloud event platforms preserve CloudEvents extension attributes end-to-end: Azure
  Event Grid explicitly documents extension attribute pass-through; Google Cloud Pub/Sub
  preserves extensions via its CloudEvents protocol binding; Apache Kafka's binding spec
  guarantees that mapping functions must not modify CloudEvents. AWS EventBridge supports custom
  extensions via input transformers; end-to-end behavior for auth context attributes is not
  explicitly documented but consistent with its general extension support.
- Industry vendors (Atlassian `accountId`, Salesforce `CreatedById`) use their own fields
  rather than the CloudEvents standard. Their patterns informed the design but predate the
  CloudEvents Auth Context extension.
- IRS Pub. 1075 requires unique user identification; it does not require actor type labeling.
  The `authtype` attribute satisfies this requirement as part of the standard extension and
  enables broker-level filtering by principal type at no additional cost.

## Considered Options

- **(A)** Custom `actor` attribute carrying `userId` only
- **(B)** ✓ CloudEvents Auth Context extension: `authid` (userId, no PII) + `authtype`
  (principal type, required when using extension)
- **(C)** No envelope attribute; rely on application-level audit log separate from events

## More Information

**Customization:** The `authtype` enum is defined by the CloudEvents Auth Context extension
spec. States needing additional principal types can use `authclaims` to carry supplementary
claims without extending the enum.

From [identity-access](../concepts/identity-access.md).
