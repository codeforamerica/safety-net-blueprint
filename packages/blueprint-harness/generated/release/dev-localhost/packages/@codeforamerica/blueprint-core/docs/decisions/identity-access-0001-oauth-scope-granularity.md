---
description: "Coarse per-domain scopes at IdP; fine-grained enforcement via JWT `permissions` claims"
status: superseded by identity-access-0005
---

# OAuth scope granularity

## Context and Problem Statement

Whether OAuth scopes should be coarse (per-domain), fine-grained
(per-resource or per-operation), or omitted in favor of JWT claims alone.

## Decision Drivers

- All four vendors use a two-tier model: OAuth scopes define the outer boundary; service-level
  permissions handle fine-grained enforcement. Atlassian enforces coarse-to-moderate scopes at
  the API gateway; Salesforce issues broad default scopes (`api`, `full`) with fine-grained
  access at the service layer; ServiceNow binds scopes per endpoint.
- Fine-grained OAuth scopes do not eliminate service-level permission checks — they duplicate
  the enforcement that the JWT `permissions` array already provides, adding IdP configuration
  overhead with no reduction in enforcement code.

## Considered Options

- **(A)** ✓ Coarse per-domain scopes at the IdP (`intake:read`, `workflow:write`) + fine-grained
  enforcement via JWT `permissions` claims at the domain API
- **(B)** Fine-grained per-operation scopes at the IdP (e.g., `applications:approve`)
- **(C)** No OAuth scopes; rely entirely on JWT `permissions` claims

## More Information

**Customization:** States can define additional scopes at their IdP for state-specific
integrations. States with stricter gateway enforcement can adopt more granular scopes via
overlay on the security scheme.

From [identity-access](../concepts/identity-access.md).
