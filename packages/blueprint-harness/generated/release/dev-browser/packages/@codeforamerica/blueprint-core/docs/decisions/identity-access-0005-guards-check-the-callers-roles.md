---
description: "Contracts read a caller's id and roles, and guards check the roles; they declare no OAuth scopes or grant types, for people or for services"
status: accepted
---

# Guards check the caller's roles

## Context and Problem Statement

What the contracts say about who may do what, and how a service with no user
present signs in. [Decision 1](identity-access-0001-oauth-scope-granularity.md)
chose coarse OAuth scopes, one per domain, at the identity provider, with finer
checks from a `permissions` claim in the token.
[Decision 2](identity-access-0002-service-to-service-authentication.md) chose
the OAuth 2.0 client credentials grant for services, with a `service` scope.
The contracts declare neither: what they check is the caller's roles.

## Decision Drivers

- A state machine guard is the one place the contracts say who may take an
  action, and it names roles: `actors: [agent]`. A role is a name any sign-in
  scheme can carry, a header or a token claim alike.
- Scopes, grant types and permission strings are set up in an identity
  provider, which isn't part of the contracts. A security scheme can name
  them, but nothing in the contracts would check them.
- The framework's default scheme, `callerId`, is a header with no token, so
  it has no scopes. A deployment chooses its own scheme by overlay
  ([Decision 4](identity-access-0004-api-security-declarations.md)).
- Every event records who caused it, by id and kind of caller
  ([Decision 3](identity-access-0003-event-actor-provenance.md)), so a
  service's actions are traced the same way as a person's, whatever grant it
  signed in with.

## Considered Options

- **(A)** Coarse scopes per domain and a `permissions` claim, with client
  credentials for services, as Decisions 1 and 2 chose.
- **(B) ✓** The contracts read the caller's id and roles, through the scheme's
  `x-caller`, and guards check the roles. Scopes and grant types are the
  deployment's.

## Decision Outcome

Chosen option: B. A guard lists the roles that may take an action; a caller
with none of them is refused with `403`. A guard's conditions can also read
`caller.id`, `caller.roles` and any other field the scheme's `x-caller` names,
such as the safety net's `caller.counties`. The roles are the values of
`RoleType`, which a set extends by overlay; its `system` role is for services
and background work. No contract declares an OAuth scope; the harness's OAuth
environment declares none. This replaces
[Decision 1](identity-access-0001-oauth-scope-granularity.md) and
[Decision 2](identity-access-0002-service-to-service-authentication.md).
Decision 2's point that a service account has an id like a person's, so its
actions are recorded the same way, still holds.

### Consequences

A deployment that uses OAuth scopes or a client credentials grant sets them
up in its identity provider and its scheme's overlay; the contracts don't
check them. A permission finer than a role, such as one person's access to one
record, is a guard condition, or the deployment's own check.

## More Information

From [identity-access](../concepts/identity-access.md).
