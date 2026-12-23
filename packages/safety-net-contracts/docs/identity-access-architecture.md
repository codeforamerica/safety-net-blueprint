---
description: "Safety net's users, roles and claims, and the regulations they answer to."
---

# Identity & Access

Safety net's identity-access domain: the User Service, its users, roles and claims, how tokens
live, and the regulations it answers to. How any blueprint API authenticates and authorizes
callers is the framework's [Identity & Access](../../blueprint-core/docs/concepts/identity-access.md).

## Entity model

### User

The central identity record. Stored in the User Service. Contains identity and authorization
data only — no links to domain entities. Domain entities that need to associate with a user hold
a `userId` reference pointing back to User Service. This matches the pattern used by IBM Cúram
(`ConcernRole.userAccount`), ServiceNow (`Task.assigned_to`), and Salesforce (`Contact.OwnerId`).

Key fields:
- `id` — stable UUID; the primary identifier on the User REST resource. Exposed as `userId` in
  JWT claims (`BackendAuthContext`). The `userId` field on the REST resource is a derived alias
  (`x-derived: "object.id"`) — same value, different name for JWT context compatibility.
- `roles` — Role object containing `name` (RoleType) and `permissions` (array of
  `{resource}:{action}` strings, e.g., `applications:read`)

All major platforms have an equivalent user identity concept with a stable, non-email identifier.

### JWT Claims (BackendAuthContext)

The minimal authorization context embedded in a JWT for API enforcement. Derived at login from
User Service data; not a persisted entity.

Key fields:
- `userId` — matches `User.id`; the value carried in the `authid` event extension attribute.
  On the User REST resource, `userId` is a derived field (`x-derived: "object.id"`) — same UUID
  as `id`, exposed under this name for JWT claim compatibility.
- `roles` — Role object containing `name` (RoleType) and `permissions` (array of
  `{resource}:{action}` strings, e.g., `applications:read`)

Organizational scope claims (`counties`, `districts`, `programs`, etc.) are not part of the
base BackendAuthContext. States add them via overlay — see [Customization](#customization).

See [Decision 1](../../blueprint-core/docs/concepts/identity-access.md#decision-1-oauth-scope-granularity) for how OAuth scopes relate to this model.

### FrontendAuthContext

Extends BackendAuthContext with `ui` (available modules and action flags) and `preferences`
(display settings). Returned by `GET /users/me`. Backend domain APIs never receive this context.

The `ui` object uses `additionalProperties: true` with flat example fields. There is no
prescribed structure — states define their own fields via overlay. The baseline provides example
fields (`availableModules`, boolean action flags) as a starting point.

### Role hierarchy

```
state_admin
    │
    ├── county_admin
    │       │
    │       └── supervisor
    │               │
    │               └── case_worker
    │
    └── partner_readonly

applicant (separate hierarchy — self-service only)
```

The hierarchy is conceptual; the User Service computes the `permissions` array for each role.
States extend the `RoleType` enum via overlay to add state-specific roles.

| Role | Permissions | Data scope |
|---|---|---|
| `applicant` | applications:read/create/update, persons:read, households:read | Own records (by personId) |
| `case_worker` | applications:*, persons:*, households:*, incomes:* | Assigned organizational unit(s) |
| `supervisor` | case_worker + applications:approve, persons:read:pii | Multiple organizational units |
| `county_admin` | supervisor + users:create/update, applications:delete | Assigned organizational unit |
| `state_admin` | All permissions | All organizational units |
| `partner_readonly` | applications:read, persons:read | Per agreement |

### Organizational scoping

Staff may be scoped by geography, program, or both. The base spec uses counties; states
customize via overlays.

| Pattern | Example states | JWT claim |
|---|---|---|
| County-based | California, Texas | `counties: ["06001", "06013"]` |
| District-based | — | `districts: ["D1", "D2"]` |
| Region-based | — | `regions: ["central", "northern"]` |
| Program-based | — | `programs: ["snap", "tanf"]` |
| Hybrid | — | `counties: [...], programs: [...]` |

## Authorization lifecycle

### Token states

| State | Description |
|---|---|
| `active` | Valid JWT within TTL; accepted by domain APIs |
| `expired` | TTL elapsed (15–60 minutes); client must refresh or re-authenticate |
| `revoked` | Force-invalidated due to role change or deactivation; next validation fails |

### Key transitions

- **Login → active** — IdP authenticates, User Service provides claims, JWT issued with
  configured TTL.
- **TTL elapsed → expired** — Client presents refresh token or re-authenticates.
- **Role change → revoked** — User Service flags the change; subsequent API calls fail,
  requiring re-authentication. Short TTL bounds the exposure window.

## Regulatory requirements

### IRS Publication 1075 — Federal Tax Information (FTI)

States receiving FTI through federal data matching (e.g., IRS income verification for SNAP
eligibility) must meet IRS Pub. 1075 safeguard requirements:

| Requirement | Description |
|---|---|
| Unique user identification | Every action on FTI must be associated with a unique, individually assigned identifier — not a shared account |
| Actor capture | Audit records must identify who performed each action |
| Audit log retention | 7 years minimum for all records involving FTI access |
| Weekly log review | Audit logs must be reviewed weekly |

The User Service provides unique user identification. States must implement audit log archival
independently — see [Capability coverage](../../blueprint-core/docs/concepts/identity-access.md#capability-coverage).

### NIST SP 800-53 / FedRAMP

| Control | Requirement |
|---|---|
| AC-2 | Unique user identification in all audit logs |
| AU-2 / AU-3 | Audit records must include: user identity, event type, time, outcome |
| OAuth 2.0 | Required for API authentication under FedRAMP baseline |

## Customization

States can override the following via overlay, beside what the framework allows ([Customization](../../blueprint-core/docs/concepts/identity-access.md#customization)):

- **BackendAuthContext scope fields** — Add state-specific organizational scope claims
  (`counties`, `districts`, `regions`, `programs`). The base BackendAuthContext has no scope
  fields — states define what they need via overlay. Example: California adds `counties`; a
  district-based state adds `districts` instead.
- **RoleType enum** — Extend with state-specific roles (e.g., `regional_coordinator`). The
  User Service implementation computes permissions for extended roles.
- **`ui` object fields** — The `UiPermissions` schema uses `additionalProperties: true`. States
  define their own fields via overlay with no baseline constraint on structure.

## Contract artifacts

| Artifact | File |
|---|---|
| User Service API | `packages/safety-net-contracts/src/domains/identity-access/users-openapi.yaml` |
| Identity-access domain schemas | `packages/safety-net-contracts/src/domains/identity-access/identity-access-schema.yaml` |
| JWT claim schemas (`BackendAuthContext`, `JwtClaims`, `FrontendAuthContext`, `Role`) | `packages/safety-net-contracts/src/domains/identity-access/identity-access-schema.yaml` |

## Out of scope

| Capability | Domain | Notes |
|---|---|---|
| CaseWorker operational data (skills, team, workload) | Workflow | Owned by the Workflow domain |
| Person identity (name, SSN, contact details) | Intake | Owned by the Intake domain |
| Work assignments and task routing | Workflow | Owned by the Workflow domain |
| Policy decision engines (OPA, Cedar) | State extension | Baseline JWT model covers standard needs; states may adopt a PDP via overlay |

## Compliance capabilities

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Audit log retention (7-year FTI) | Enterprise platforms delegate log archival to SIEM or cloud storage | **Adapter layer** — states handling FTI configure external archival at their IdP/infrastructure layer |
| MFA policy enforcement | All major platforms delegate MFA policy to the IdP | **Adapter layer** — IdP responsibility; baseline contracts have no opinion on MFA policy |

## References

- [User Service API](../src/domains/identity-access/users-openapi.yaml)
- IRS Publication 1075 — Safeguarding Federal Tax Information
- NIST SP 800-53 Rev. 5 — Security and Privacy Controls
