---
description: "Rules for how callers sign in, per environment, how actions check a caller's roles, and who may publish an event."
---

# Security

These are the rules for declaring how callers sign in and what they may do.
For why it works this way, and how the parts fit, see
[Identity and Access](../concepts/identity-access.md).

## Signing in

### Shared security schemes

Define how callers sign in once, in the framework's
`components/security-schemes.yaml`, not in each API. Its one scheme,
`callerId`, reads the caller's id from the `X-Caller-Id` header and their
roles from `X-Caller-Roles`. It identifies a caller without verifying them,
as the [mock server](../../../blueprint-mock-server/docs/mock-server.md#caller-context)
does. For a real deployment, replace it with an
[overlay](../guides/overlay-guide.md): OpenID Connect or OAuth 2.0 pointing
at your identity provider, a bearer JWT, or a cookie.

Name the token claims, or headers, that identify the caller with [`x-caller`](extensions.md#x-caller),
so contracts can read `id`, `roles`, and any other field you name, such as
`teams`: a guard condition, written in CEL, as `caller.id`, and a value
expression in a step as `$caller.id`. With no `x-caller`, a token scheme
reads `sub` and `roles`. Give `id` the id your records hold for the caller,
not the identity provider's own id, when the two differ.

### API security declarations

Don't write a top-level `security` in a domain API. Release makes every
domain API require the shared schemes, as alternatives, and validation
reports a top-level `security` naming any other scheme
(`top-level-security`). Declare `security` on an operation only where it
differs:

- `security: []` for a public operation.
- A scheme of the API's own, such as an API key, declared in its
  `components.securitySchemes`.
- `callerId`, on an operation of an [adapter](../concepts/adapters.md)'s
  API that needs the caller signed in. Release replaces it with the
  environment's schemes. An adapter's API gets no top-level requirement.

Don't add security to AsyncAPI documents. Events from outside the server
arrive through `publishEvent`, an OpenAPI operation that already requires
sign-in; see [Event publishing](#event-publishing).

### Per environment

When an environment signs in differently, such as the `X-Caller-Id` header
on a test site and OpenID Connect in production, put the difference in that
environment's overlay. It changes the framework's
`components/security-schemes.yaml` and nothing else; release refuses an
environment overlay that changes anything else. Put the overlay in the
environment's folder, beside its `.env`, for `blueprint-release
--environment`, or name it with `--env-overlay`. Write a value that differs,
such as the identity provider's address, as a `${VAR}` the environment's
`.env` fills in.

```yaml
# environments/production/sign-in.yaml
overlay: 1.0.0
info:
  title: production
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: "$"
    update:
      oidc:
        type: openIdConnect
        openIdConnectUrl: ${OIDC_DISCOVERY_URL}
        x-caller: {id: userId, roles: roles}
  - target: "$.callerId"
    remove: true
```

Never write a secret, such as a client secret, in a contract, an overlay or
an `.env` file: everything released is published. Whatever runs the
contracts reads secrets from its own environment, and an adapter holds the
credentials for the service it calls in its own deployment. See
[Release](../concepts/build-and-release.md#7-release).

### On the mock server

The mock server reads the caller as the scheme says: from the `x-caller`
claims of a token, without checking it, or from `X-Caller-Id` and
`X-Caller-Roles`. Run as a server with an OpenID Connect scheme, it also
checks a token a request sends against the provider's published keys (its
signature, issuer and expiry), and answers a bad one with `401`. A request
with no token is still identified by the headers. The mock in a page never
checks tokens.

## Authorization

### Roles

The roles a contract set has are the values of `RoleType`, in the
framework's `defs/enums.yaml`: `readonly`, `readwrite`, `admin` and `system`.
Add your own with an overlay:

```yaml
overlay: 1.0.0
info:
  title: Ticket roles
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/defs/enums.yaml
actions:
  - target: "$.$defs.RoleType.enum"
    update: [agent]
```

Validation reports a guard naming a role that isn't in `RoleType`
(`invalid-actor-role`), and a set with no `RoleType` at all
(`missing-role-vocabulary`).

### Guards

Say who may take a state machine action with its guards. A guard clause
lists `actors`, the roles allowed, and `conditions`, named checks on the
record, which can read the caller:

```yaml
actions:
  - id: resolve
    transition: {from: open, to: resolved}
    guards:
      - actors: [agent]
        conditions: [ticketIsAssignedToCaller]
```

The caller passes if any clause holds: within a clause, they need one of its
roles, and every condition must hold. A caller with none of the roles is
refused with `403`; a failed condition with `409`. See
[Roles in state machines](../concepts/identity-access.md#roles-in-state-machines)
and the [behavioral contract DSL](../concepts/behavioral-contract-dsl.md).

A field marked `readOnly` can only be set by the server's own calls, such
as a state machine acting as the system. A client that sets one is refused
with `422`, whatever its roles.

### Event publishing

`publishEvent` is an OpenAPI operation on the platform API, so in a release
it requires the environment's sign-in like every domain API. The server sets
`authtype` and `authid` on the event's envelope from the caller, as the
scheme identifies them (CloudEvents' authcontext extension), ignoring what
the publisher put there. The mock server doesn't require sign-in: it accepts
an event from a caller nobody identified, and marks it `authtype:
unauthenticated`.

To limit which records a caller may publish events about, guard the
reaction that follows the event: compare `this.authid` with a field the
record keeps, such as the id of the person who started it, and ignore an
event from anyone else. See [Published from outside](events.md#published-from-outside).

## Sensitive fields

Mark a field that holds sensitive data with
[`x-data-classification`](extensions.md#x-data-classification), which says
what kind of data it holds, or with [`x-pii: true`](extensions.md#x-pii)
when none of its values fits. An annotation file can classify a field too,
with `dataClassification`; see
[Contract metadata](../concepts/contract-metadata.md). Validation warns when
a list lets callers sort by a marked field (`sortable-sensitive-field`),
since sort order can reveal it, and by a field whose name usually holds
personal information, such as `email`, `phoneNumber`, `dateOfBirth` or
`address`, marked or not.

## Not built yet

- Returning fewer fields, or masked values, to callers whose roles don't
  allow a field.
- Rate limiting, with `429` and `Retry-After`.
- Security headers, such as `Strict-Transport-Security`, and CORS settings
  per environment. The mock server allows any origin.
- Audit logging of API access. Events record who caused each change
  ([event actor provenance](../concepts/identity-access.md#event-actor-provenance));
  reads aren't recorded.
