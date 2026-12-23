---
description: "Authentication, authorization, rate limiting, security headers and audit logging."
---

# Security

## Authentication

How clients prove their identity. The API layer validates tokens but does
not implement the identity provider - that's state-specific infrastructure.

### Supported methods

Supported authentication methods (state chooses which to implement)

#### OAuth2 OIDC

OAuth 2.0 with OpenID Connect (recommended for user-facing apps)

- `token_type`: Bearer
- `header`: Authorization: Bearer \<token>
- `token_format`: JWT (recommended) or opaque
- `discovery`: /.well-known/openid-configuration
- `note`: State configures their IdP (Okta, Azure AD, Auth0, state-specific)

#### API key

API keys for server-to-server integration

- `header`: X-API-Key: \<key>
- `use_cases`:
  - Batch jobs
  - Legacy system integration
  - Internal service-to-service
- `note`: Simpler but less secure; use OAuth for user context

#### mTLS

Mutual TLS with client certificates

- `use_cases`:
  - High-security integrations
  - Federal system connections
- `note`: Certificate management is state responsibility

### OpenAPI security schemes

OpenAPI security schemes: how callers sign in

Define how callers sign in once, in the framework's components/security-schemes.yaml.
The framework's default is callerId, the X-Caller-Id header, which
identifies a caller without verifying them. Replace it with an overlay:
OpenID Connect or OAuth 2.0 pointing at the state's identity provider, a
bearer JWT, or a cookie. Where an environment signs in differently, put
the difference in that environment's overlay (blueprint-release
--env-overlay), and a value that differs, such as the provider's address,
in a ${VAR} its env file fills in. Never write a secret in a contract,
an overlay or an env file: everything released is published. An adapter
holds the credentials for the service it calls, in its own deployment.
Name the claims, or headers, that identify the caller with x-caller, so
guards can read $caller.id and $caller.roles.

Don't write top-level security in a domain API: release requires the
shared schemes on every one. Declare operation-level security only where
an operation differs: [] for a public one, its own scheme, or callerId on
an adapter's operation that needs the caller signed in, which release
replaces with the environment's schemes. See
packages/blueprint-core/docs/concepts/identity-access.md, API security declarations.

#### Example

```yaml
# environments/production.yaml
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: "$"
    update:
      bearerAuth:
        type: openIdConnect
        openIdConnectUrl: https://login.example.gov/.well-known/openid-configuration
        x-caller: {id: userId, roles: roles}
  - target: "$.callerId"
    remove: true
```

#### apiKeyAuth

- `type`: apiKey
- `in`: header
- `name`: X-API-Key
- `description`: API key for server-to-server calls, declared on the operations that take it

### Token validation

Token validation requirements

#### Required claims

- `sub`: Subject (user or service identifier)
- `iat`: Issued at timestamp
- `exp`: Expiration timestamp

#### Recommended claims

- `iss`: Issuer (IdP identifier)
- `aud`: Audience (this API)
- `scope`: OAuth scopes granted
- `roles`: User roles (for RBAC)
- `tenant_id`: State/county identifier (if multi-tenant)

### State configuration

State configuration guidance

Each state configures their identity provider. The API layer needs:

- JWKS endpoint (for JWT validation)
- Issuer URL (for token verification)
- Audience value (this API's identifier)
- Clock skew tolerance

#### Environment variables

- `AUTH_JWKS_URI`: https://idp.example.gov/.well-known/jwks.json
- `AUTH_ISSUER`: https://idp.example.gov
- `AUTH_AUDIENCE`: safety-net-api
- `AUTH_CLOCK_SKEW_SECONDS`: 60

## Authorization

> Status: Not yet implemented

NOTE: Authorization rules may vary by state. This defines the patterns;
specific role definitions are state-configurable.

What authenticated users can do. Combines role-based access control (RBAC)
with attribute-based rules (ABAC) for fine-grained permissions.

### Event publishing

Who may publish an event with publishEvent

publishEvent is an OpenAPI operation on the platform API, so it requires
the environment's sign-in like every domain API; don't add security to
AsyncAPI documents for it. AsyncAPI security describes connecting to a
broker, and its scheme types differ from OpenAPI's, so it can't refer to
the shared schemes. Limit which records a caller may publish for with a
guard on the reaction that follows the event, comparing this.authid with
a field the record keeps: the transcription session records startedById
and ignores an adapter event whose authid isn't that caller. The server sets authtype and authid
on the envelope from the caller, as the scheme identifies them (CloudEvents'
authcontext extension), ignoring what the publisher put there; nobody
identified is authtype unauthenticated. See events.md, published_from_outside.

### Scopes

OAuth scopes (coarse-grained API access)

OAuth scopes control broad API access categories

#### Standard scopes

| name | description |
| --- | --- |
| `applications:read` | Read applications |
| `applications:write` | Create/update applications |
| `tasks:read` | Read tasks |
| `tasks:write` | Update task status, assignments |
| `cases:read` | Read case information |
| `cases:write` | Update cases |
| `config:read` | Read configuration |
| `config:admin` | Modify configuration (admin only) |
| `audit:read` | Read audit logs |

### RBAC

Role-based access control

Roles provide bundles of permissions. Roles are state-configurable but
should follow this general hierarchy.

#### Standard roles

- `client`
  - `description`: Person applying for/receiving benefits
  - `typical_scopes`: [applications:read, applications:write]
  - `constraints`: Own data only
- `authorized_representative`
  - `description`: Representative acting on behalf of clients
  - `typical_scopes`: [applications:read, applications:write]
  - `constraints`: Delegated clients only
- `caseworker`
  - `description`: Staff processing applications and tasks
  - `typical_scopes`: [applications:read, tasks:read, tasks:write, cases:read]
  - `constraints`: Assigned work only
- `supervisor`
  - `description`: Team lead with approval authority
  - `typical_scopes`: [applications:read, tasks:read, tasks:write, cases:read, cases:write]
  - `constraints`: Team's work, can reassign
- `office_manager`
  - `description`: Office-level administration
  - `typical_scopes`: [applications:read, tasks:read, cases:read, config:read]
  - `constraints`: Office scope
- `program_admin`
  - `description`: Program configuration and reporting
  - `typical_scopes`: [config:read, config:admin, audit:read]
  - `constraints`: No case-level PII access
- `auditor`
  - `description`: Read-only access for compliance review
  - `typical_scopes`: [applications:read, tasks:read, cases:read, audit:read]
  - `constraints`: Read-only, all data

#### State customization

States may define additional roles or modify scope assignments.
Role names should remain consistent for interoperability.

### ABAC

Attribute-based access control

Fine-grained rules based on resource and user attributes.
Evaluated after RBAC role check passes.

#### Example rules

| rule | condition |
| --- | --- |
| Caseworker can only access assigned cases | `resource.assignedToId == user.id` |
| Supervisor can access team's cases | `resource.assignedToId IN user.teamMemberIds` |
| Office manager can access office's cases | `resource.officeId == user.officeId` |
| Can only view cases for programs user is certified for | `resource.programType IN user.certifiedPrograms` |

### Field level

Field-level authorization

Some fields require additional authorization beyond endpoint access.
Same endpoint may return different fields based on role.

#### Sensitive fields

- `socialSecurityNumber`
  - `full_access`: [auditor, assigned_caseworker_during_verification]
  - `masked_access`: [supervisor, office_manager] — Last 4 only
  - `no_access`: [client] — Cannot see own SSN in API response
- `internalNotes`
  - `full_access`: [caseworker, supervisor]
  - `no_access`: [client, authorized_representative]

#### Implementation

Use response filtering at the API layer. Do not rely on clients
to hide fields - the API must not return unauthorized data.

## Rate limiting

> Status: Not yet implemented

Protects the API from abuse and ensures fair resource allocation.
Typically implemented at API gateway level.

### Headers

Standard headers

| name | description |
| --- | --- |
| `X-RateLimit-Limit` | Maximum requests allowed in window |
| `X-RateLimit-Remaining` | Requests remaining in current window |
| `X-RateLimit-Reset` | Unix timestamp when window resets |
| `Retry-After` | Seconds to wait before retrying (on 429 response) |

### Default tiers

Rate limit tiers (state-configurable)

- `standard`
  - `requests_per_minute`: 60
  - `requests_per_hour`: 1000
  - `applies_to`: Default for authenticated users
- `elevated`
  - `requests_per_minute`: 300
  - `requests_per_hour`: 5000
  - `applies_to`: Trusted internal services
- `batch`
  - `requests_per_minute`: 10
  - `requests_per_hour`: 100
  - `note`: Batch endpoints; each batch counts as N requests

### Rate limit response

Response when rate limited

- `status`: 429

#### Body

- `code`: RATE_LIMIT_EXCEEDED
- `message`: Too many requests
- `retryAfter`: \<seconds>

## Security headers

> Status: Not yet implemented

Standard HTTP security headers for all responses

### Required headers

- `Strict-Transport-Security`
  - `value`: max-age=31536000; includeSubDomains
  - `description`: Enforce HTTPS
- `X-Content-Type-Options`
  - `value`: nosniff
  - `description`: Prevent MIME type sniffing
- `X-Frame-Options`
  - `value`: DENY
  - `description`: Prevent clickjacking
- `Cache-Control`
  - `value`: no-store
  - `description`: Prevent caching of sensitive data
  - `note`: May be relaxed for public/static endpoints

### CORS

Cross-Origin Resource Sharing (state-configurable)

#### Configuration

- `allowed_origins`: State configures allowed frontend domains
- `allowed_methods`: [GET, POST, PATCH, DELETE, OPTIONS]
- `allowed_headers`: [Authorization, Content-Type, X-API-Key, Idempotency-Key]
- `expose_headers`: [X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset]
- `max_age`: 86400

## Audit logging

> Status: Not yet implemented

All API access must be logged for compliance and security monitoring.
Logs must NOT contain PII - use correlation IDs to link to secure storage.

### Required fields

- `timestamp`: ISO 8601 format
- `correlation_id`: Request correlation ID
- `user_id`: Authenticated user identifier
- `user_role`: Role used for this request
- `client_ip`: Originating IP address
- `method`: HTTP method
- `path`: Request path (without query params)
- `resource_type`: Type of resource accessed
- `resource_id`: ID of resource accessed (if applicable)
- `action`: Logical action (create, read, update, delete)
- `status_code`: HTTP response status
- `response_time_ms`: Request duration

### Sensitive access logging

Additional logging for sensitive data access

#### Triggers

- SSN viewed (even read access)
- PII exported
- Bulk data access
- Configuration changes
- Failed authorization attempts

#### Additional fields

- `fields_accessed`: Which sensitive fields were returned
- `business_justification`: If provided by user
- `supervisor_notified`: For break-glass access

### PII handling

Never log PII directly

#### Guidance

- Log resource IDs, not resource content
- Log field names accessed, not field values
- Use correlation ID to link to audit detail in secure storage
- Mask any PII that must appear in logs (e.g., last 4 of SSN)

## Correlation IDs

> Status: Not yet implemented
