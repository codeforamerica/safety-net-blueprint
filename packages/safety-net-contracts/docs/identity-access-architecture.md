---
description: "Safety net's users, roles and claims, and the regulations they answer to."
---

# Identity & Access

Safety net's identity-access domain: the User Service, its users, roles and claims, and the
regulations it answers to. How any blueprint API authenticates and authorizes callers is the
framework's [Identity & Access](../../blueprint-core/docs/concepts/identity-access.md).

## How safety net callers sign in

Safety net follows the arrangement in the framework's
[Signing in to a deployment](../../blueprint-core/docs/concepts/identity-access.md#signing-in-to-a-deployment):
the state's identity provider signs people in and issues a JSON Web Token (JWT), and the User
Service in this domain supplies the claims it carries.

```
Frontend ──login──▶ Identity provider ──GET /token/claims/{sub}──▶ User Service
   │                                                      (at sign-in: userId, roles, counties)
   ├──GET /users/me──▶ User Service (ui and preferences for the frontend)
   │
   └──Authorization: Bearer JWT──▶ Domain APIs (check the token, read the caller from its claims)
```

- **User Service:** at sign-in, the identity provider calls `GET /token/claims/{sub}` for the
  user's id, roles and counties, and adds them to the JWT. A service account signing in with
  client credentials skips this call. `GET /users/me` gives the frontend its `ui` and
  `preferences`.
- **Domain APIs:** the sign-in overlay, [`src/overlays/sign-in.yaml`](../src/overlays/sign-in.yaml),
  maps the `userId`, `roles` and `counties` claims to the caller, so a state machine guard's
  `actors` are checked against the caller's roles. The `permissions` in each role are there
  for an implementation that checks them itself.

A state not using JWTs removes `/token/claims/{sub}` by overlay, and its domain APIs then look
the caller's roles up on each request.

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

Organizational scope claims are not declared in BackendAuthContext. The baseline uses counties:
the User record has `counties`, and the sign-in overlay reads a `counties` claim as
`$caller.counties`. A state scoped another way (`districts`, `programs`, etc.) adds its own claims
via overlay — see [Customization](#customization).

See [Decision 5](../../blueprint-core/docs/decisions/identity-access-0005-guards-check-the-callers-roles.md) for how the framework checks roles.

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

system (service accounts for background and service-to-service work)
```

The hierarchy is conceptual; the User Service computes the `permissions` array for each role.
States extend the `RoleType` enum via overlay to add state-specific roles.

The table below is an example of permissions a User Service might compute. The contracts don't
define permission strings, and the resources named are illustrations, not a list of the
contracts' resources.

| Role | Example permissions | Example data scope |
|---|---|---|
| `applicant` | applications:read/create/update, persons:read | Own records (by personId) |
| `case_worker` | applications:*, persons:*, incomes:* | Assigned organizational unit(s) |
| `supervisor` | case_worker + applications:approve, persons:read:pii | Multiple organizational units |
| `county_admin` | supervisor + users:create/update, applications:delete | Assigned organizational unit |
| `state_admin` | All permissions | All organizational units |
| `partner_readonly` | applications:read, persons:read | Per agreement |
| `system` | What the service account's job needs | None |

### Organizational scoping

Staff may be scoped by geography, program, or both. The baseline uses counties; states
customize via overlays.

**Not built yet:** filtering by scope. The sign-in overlay maps the `counties` claim to the
caller, but no guard or query reads `caller.counties`, so nothing limits staff to their
counties.

| Pattern | JWT claim |
|---|---|
| County-based | `counties: ["06001", "06013"]` |
| District-based | `districts: ["D1", "D2"]` |
| Region-based | `regions: ["central", "northern"]` |
| Program-based | `programs: ["snap", "tanf"]` |
| Hybrid | `counties: [...], programs: [...]` |

## Token lifetime

A token carries the user's roles and counties as they were at sign-in, so a change takes effect
when the user next gets a token. Keep token lifetimes short; see
[Signing in to a deployment](../../blueprint-core/docs/concepts/identity-access.md#signing-in-to-a-deployment).

**Not built yet:** revoking a token. The User Service has no way to mark a token revoked when a
user's roles change or the user is deactivated.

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

What events about FTI must carry is in [Compliance](concepts/compliance.md#data-classifications).

The User Service provides unique user identification. States must implement audit log archival
independently — see [Compliance capabilities](#compliance-capabilities).

### NIST SP 800-53

| Control | Requirement |
|---|---|
| AC-2 (Account Management) | Accounts are individually assigned, approved and reviewed |
| IA-2 (Identification and Authentication) | Each user is uniquely identified and authenticated |
| AU-2 / AU-3 | Audit records must include: user identity, event type, time, outcome |

## Customization

States can override the following via overlay, beside what the framework allows ([Customization](../../blueprint-core/docs/concepts/identity-access.md#customization)):

- **BackendAuthContext scope fields** — Add state-specific organizational scope claims
  (`counties`, `districts`, `regions`, `programs`) to BackendAuthContext, and name them in the
  sign-in overlay's `x-caller`, which reads `counties` in the baseline. A district-based state
  adds `districts` instead.
- **RoleType enum** — Extend with state-specific roles (e.g., `regional_coordinator`). The
  User Service implementation computes permissions for extended roles.
- **`ui` object fields** — The `UiPermissions` schema uses `additionalProperties: true`. States
  define their own fields via overlay with no baseline constraint on structure.

## Contract artifacts

| Artifact | File |
|---|---|
| User Service API | [`users-openapi.yaml`](../src/domains/identity-access/users-openapi.yaml) |
| Identity-access domain schemas | [`identity-access-schema.yaml`](../src/domains/identity-access/identity-access-schema.yaml) |
| JWT claim schemas (`BackendAuthContext`, `JwtClaims`, `FrontendAuthContext`, `Role`) | [`identity-access-schema.yaml`](../src/domains/identity-access/identity-access-schema.yaml) |
| Sign-in overlay | [`sign-in.yaml`](../src/overlays/sign-in.yaml) |

## Out of scope

Staff are Users in this domain. Data about them as workers is planned in Case Management.

| Capability | Domain | Notes |
|---|---|---|
| Worker data (skills, team, office, caseload) | Case Management | Planned; see [Case Management](case-management-architecture.md) |
| Person identity (name, SSN, contact details) | Client Management | See [Client Management](client-management-architecture.md) |
| Work assignments and task routing | Workflow | Owned by the Workflow domain |
| Policy decision engines (OPA, Cedar) | State extension | Baseline JWT model covers standard needs; states may adopt a policy decision point (PDP), a separate service that answers access questions, via overlay |

## Compliance capabilities

| Capability | Industry standard | Blueprint status |
|---|---|---|
| Audit log retention (7-year FTI) | Enterprise platforms delegate log archival to a security information and event management (SIEM) system or cloud storage | **Adapter layer** — states handling FTI configure external archival at their IdP/infrastructure layer |
| Immediate token revocation | All major platforms support token blocklists or session invalidation | **Adapter layer** — JWT TTL bounds the exposure window (15–60 min); states requiring immediate revocation implement a blocklist or switch to session auth via overlay |
| MFA policy enforcement | All major platforms delegate MFA policy to the IdP | **Adapter layer** — IdP responsibility; baseline contracts have no opinion on MFA policy |

## References

- [User Service API](../src/domains/identity-access/users-openapi.yaml)
- IRS Publication 1075 — Safeguarding Federal Tax Information
- NIST SP 800-53 Rev. 5 — Security and Privacy Controls
