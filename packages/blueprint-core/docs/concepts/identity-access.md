---
description: "How contracts say who is calling and what they may do: the APIs' security declarations, sign-in per environment, caller roles, and who sent each event."
---

# Identity and Access

This doc covers what the framework says about callers: how a domain's API
declares how callers sign in, how that differs between
[environments](build-and-release.md#7-release), how a
[state machine](behavioral-contract-dsl.md) checks a caller's roles, and how
each [event](inter-domain-communication.md) records who caused it. Your
system's own users, roles and sign-in service aren't the framework's: you
describe them in contracts of your own, or use a sign-in service you already
have. The safety-net contracts' [Identity and Access](../../../safety-net-contracts/docs/identity-access-architecture.md)
is one example.

## The caller

Every request to a domain's API has a caller: the person or service making it.
The framework reads two things about a caller:

- an **id**, the id your records hold for that person or service;
- **roles**, a list of names such as `agent` or `admin`.

How a request identifies its caller, such as by a header or a sign-in token,
is set by the API's [security scheme](#api-security-declarations), and the
scheme can name more fields, such as the teams a caller belongs to. Contracts
read the same fields whatever the scheme is:

- in a state machine step's value, such as `set:` or an `emit:`'s `data`,
  with a `$`: `$caller.id`, `$caller.roles`, `$caller.teams`;
- in a [CEL](https://cel.dev/) condition, such as a guard's `condition`,
  without one: `caller.id`, `"admin" in caller.roles`.

## Roles in state machines

A state machine action's guards say who may take it. A guard clause lists
`actors`, the roles allowed, and `conditions`, named checks on the record:

```yaml
actions:
  - id: resolve
    transition: {from: open, to: resolved}
    guards:
      - actors: [agent]
        conditions: [ticketIsAssignedToCaller]
```

The caller passes if any clause is satisfied: within a clause, they must have
one of its roles and every condition must hold. A caller without a listed
role is refused with `403`; a failed condition is refused with `409`. A
condition is a named guard whose CEL `condition` can read the caller, such as
`object.assignedToId == caller.id`. See the
[behavioral contract DSL](behavioral-contract-dsl.md).

The roles a guard can name are the values of `RoleType`, in the framework's
`base-contracts/defs/enums.yaml`: `readonly`, `readwrite`, `admin` and
`system`. A role of your own, such as `agent` above, is added with an
[overlay](../guides/overlay-guide.md) on that file; validation reports a
guard naming a role `RoleType` doesn't have (`invalid-actor-role`):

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

See [Roles](../conventions/security.md#roles) in the security conventions.

The contracts check roles, not what a role means. Who has each role, and what
data each may see, is up to the service that signs callers in and the
services that implement the contracts.

## API security declarations

How callers sign in is defined once, in the framework's
`base-contracts/components/security-schemes.yaml`, as OpenAPI security
schemes. The framework's default is `callerId`: the caller's id in the
`X-Caller-Id` header and their roles in `X-Caller-Roles`. It identifies a
caller without verifying anything, as the
[mock server](../../../blueprint-mock-server/docs/mock-server.md#caller-context)
does. For a real deployment, replace it with an
[overlay](../guides/overlay-guide.md), for example with OpenID Connect
pointing at your identity provider.

Release adds the requirement to every domain API: a top-level `security`
listing each shared scheme as an alternative, so a caller signs in with any
one of them, and a `$ref` to each in `components.securitySchemes`. Don't
write top-level `security` in a domain API yourself: release sets it, and one
that names a scheme other than the shared ones is a validation error
(`top-level-security`). An operation that needs something different
declares its own `security`: `[]` for a public operation, or a scheme of its
API's own, such as an API key. An operation that needs the caller signed in
when its API otherwise doesn't, such as one in an
[adapter](adapters.md)'s API, names `callerId`, and release replaces it with
the environment's schemes. An adapter's API gets no top-level requirement,
since what calls it is the blueprint's own runtime, not a person.

Events from outside the server need nothing more: they arrive through
`publishEvent`, an OpenAPI operation that already requires sign-in. AsyncAPI
documents carry no security, since AsyncAPI's security describes connecting
to a message broker, and its scheme types differ from OpenAPI's.

Each scheme can name, with `x-caller`, the token claims or headers that
identify the caller:

```yaml
bearerAuth:
  type: http
  scheme: bearer
  bearerFormat: JWT
  x-caller:
    id: userId      # the id the records hold, not the identity provider's sub
    roles: roles
    teams: teams
```

These become `$caller.id`, `$caller.roles` and `$caller.teams` in steps, and
`caller.id` and so on in conditions, whatever the scheme. With no `x-caller`,
a token scheme reads `sub` and `roles`. See
[API security declarations](../decisions/identity-access-0004-api-security-declarations.md).

### Per environment

How callers sign in is set by the set's own overlays, at build, and can
differ between environments: for example the `X-Caller-Id` header on a test
site and OpenID Connect in production. An environment where it differs has an
overlay that changes the framework's `components/security-schemes.yaml` and
nothing else, applied at release, following the Twelve-Factor App's
[build, release, run](https://12factor.net/build-release-run). A value that
differs, such as the identity provider's address, is a `${VAR}` the
environment's env file fills in. A secret, such as a client secret, is never
written in a contract, an overlay or an env file: whatever runs the contracts
reads it from its own environment.

An environment's overlay goes in its folder, beside its `.env`, or is given
with `--env-overlay`:

```bash
blueprint-build --spec=./blueprint.yaml --out=./build
blueprint-release --spec=./build --out=./release --environment=./environments/production
# or, naming the files:
blueprint-release --spec=./build --out=./release \
  --env-variables=./environments/production.env --env-overlay=./environments/production.yaml
```

The build is the same for every environment and requires no sign-in on any
API. Release applies the environment's overlay, fills in its values, then
makes every domain API require the schemes the release has. Release refuses
an environment overlay that changes anything else. See
[Release](build-and-release.md#7-release).

## Customization

Replace `callerId` in the framework's `components/security-schemes.yaml`
with any scheme OpenAPI supports (OpenID Connect, OAuth 2.0, a bearer JWT, a
cookie), for every environment or per environment (see
[Per environment](#per-environment)). Every domain API follows.

## Signing in to a deployment

The framework doesn't include a sign-in service; a deployment uses an
identity provider. The contracts read the caller's id, roles and any other
field the scheme's `x-caller` names, such as the offices a caller works for;
guards check the roles, and a guard reads a field as `caller.offices`, a
step as `$caller.offices`. They declare no OAuth
scopes or grant types: a deployment that uses scopes, or the OAuth 2.0 client
credentials grant for services and background jobs, sets them up in its
identity provider and its scheme's overlay, and the contracts don't check
them. `RoleType`'s `system` role is for services and background work, and a
service has an id like a person's, so its actions are recorded the same way. A permission finer than a role, such as
one person's access to one record, is a guard condition or the deployment's
own check. See
[Guards check the caller's roles](../decisions/identity-access-0005-guards-check-the-callers-roles.md).

A common arrangement has three parts:

- The **identity provider**, such as Auth0, Okta, Keycloak or Amazon
  Cognito, checks a person's credentials, including any multi-factor
  authentication, and issues a signed token, usually a JSON Web Token (JWT).
  A service signs in to it with client credentials. Which sign-in methods and
  multi-factor rules apply is set there, not in the contracts.
- A **user service** of your own holds each user's id and roles. At sign-in,
  the identity provider asks it for them and adds them to the token as
  claims, so the token carries the id your records hold rather than the
  identity provider's own subject (`sub`). A service account's token can
  skip this step.
- **Domain APIs** check the token's signature and expiry and read the caller
  from its claims, the ones the scheme's `x-caller` names. They make no call
  to the identity provider or the user service per request.

Because the token carries the roles, a change to someone's roles takes
effect when they next get a token. Keep token lifetimes short, minutes rather
than hours, to limit how long an old role stays in use. A deployment that
needs a change to take effect at once checks a list of revoked tokens or uses
server-side sessions instead. A deployment that doesn't put roles in the
token has its domain APIs look them up on each request.

A backend-for-frontend, a server that holds the browser's tokens and session,
or an API gateway can sit between the browser and the domain APIs. The
arrangement works with or without one, and any part, such as the identity
provider's vendor, can be swapped without changing the others.

## Event actor provenance

Each event records who caused it, with the
[CloudEvents Auth Context extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/authcontext.md)'s
attributes on its envelope:

- `authid`: the caller's id, `$caller.id`. Use an id, not personal
  information such as an email address.
- `authtype`: what kind of caller it was: `user`, `service_account`,
  `api_key`, `system`, `unauthenticated` or `unknown`. Required when `authid`
  is present.

```yaml
# CloudEvents extension attributes (on the envelope, not inside data)
authtype: service_account
authid: svc-notifications
```

Both are optional in the events contract; send them on every event you can,
so an audit trail can say who did each thing and a broker can filter by kind
of caller. The mock server sets them from the caller on the events its state
machines send, and on an event published to the platform's event log,
whatever the event itself says. See
[event actor provenance](../decisions/identity-access-0003-event-actor-provenance.md).

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [OAuth scope granularity](../decisions/identity-access-0001-oauth-scope-granularity.md) | Coarse per-domain scopes at the identity provider; finer checks by the domain's API, from the token's claims. Superseded by Decision 5. |
| 2 | [Service-to-service authentication](../decisions/identity-access-0002-service-to-service-authentication.md) | Client credentials grant; the service account has an id like a user's. Superseded by Decision 5. |
| 3 | [Event actor provenance](../decisions/identity-access-0003-event-actor-provenance.md) | CloudEvents Auth Context extension (`authid` and `authtype`) |
| 4 | [API security declarations](../decisions/identity-access-0004-api-security-declarations.md) | Shared schemes in components, chosen per set and environment; release requires them on every domain API |
| 5 | [Guards check the caller's roles](../decisions/identity-access-0005-guards-check-the-callers-roles.md) | Contracts read the caller's id and roles, and guards check the roles; no OAuth scopes or grant types |

## References

- [Events conventions](../conventions/events.md)
- [CloudEvents Auth Context Extension](https://github.com/cloudevents/spec/blob/main/cloudevents/extensions/authcontext.md)
- [CloudEvents Specification 1.0](https://cloudevents.io/)
- [OpenAPI security schemes](https://spec.openapis.org/oas/v3.1.0#security-scheme-object)
- RFC 7519: JSON Web Token (JWT)
- RFC 6749: OAuth 2.0 Authorization Framework
