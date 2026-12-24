---
description: "Client Credentials grant; service account `userId` in JWT"
status: superseded by identity-access-0005
---

# Service-to-service authentication

## Context and Problem Statement

How service accounts and batch processes authenticate to domain APIs
when no user is present.

## Decision Drivers

- All four vendors use OAuth 2.0 Client Credentials grant for machine-to-machine calls. This
  is the established pattern with no credible alternative in modern API platforms.
- Salesforce's "Run As User" pattern assigns a licensed, named user identity to a Connected
  App, making service account actions fully traceable in audit logs — same traceability as
  human users.
- IRS Pub. 1075 requires unique user identification for all FTI access, including automated
  processes. API keys without embedded user identity are insufficient.

## Considered Options

- **(A)** ✓ OAuth 2.0 Client Credentials grant; `service` scope; service account identified
  by `userId` in the JWT
- **(B)** Per-service API keys; no OAuth token; no embedded user identity
- **(C)** Mutual TLS (mTLS) for service identity; no bearer token

## More Information

**Customization:** States can require additional scopes for specific integrations and can layer
mTLS on top of bearer token auth for defense-in-depth.

From [identity-access](../concepts/identity-access.md).
