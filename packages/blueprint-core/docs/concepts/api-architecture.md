---
description: "How a domain's API is organized, and where the conventions cover errors, security, observability, configuration and reliability."
---

# API Architecture

How a domain's API is organized, and where to find the rules for running it.

## API Organization

Each [domain](domains.md) has its own API, with two kinds of request:

- **REST:** create, read, update, delete and list a resource
  (`GET /tickets`, `POST /tickets`, `GET /tickets/{ticketId}`).
- **RPC:** an action from the domain's [state machine](behavioral-contract-dsl.md),
  which the build adds to the API as a request of its own
  (`POST /tickets/{ticketId}/resolve`). See the [RPC conventions](../conventions/rpc.md).

The build also adds requests for a domain's [rulesets](rules-contracts.md) and
[compositions](resource-composition.md). Which requests a domain has depends
on its contracts: a domain with no state machine has only REST requests, and
one with a state machine has actions too. See
[Contract-Driven Architecture](contract-driven-architecture.md#contract-artifacts).

The conventions define the patterns every API follows:

- [HTTP](../conventions/http.md): errors, idempotency, sorting, streaming
  responses, tracing a request, and which API changes keep clients working.
- [Resources](../conventions/resources.md): CRUD, list endpoints and
  pagination, search, and schema patterns.
- [Security](../conventions/security.md): signing in, authorization, and
  sensitive fields.

Version numbers in paths, batch operations, long-running operations, ETags,
rate limiting, security headers and audit logging of API access aren't built
yet. Each set of conventions ends with what it doesn't cover yet, such as the
[HTTP conventions](../conventions/http.md#not-built-yet).

---

## Vendor independence

Contracts define what the system must do. Whoever builds a domain's service
can use any product behind it, and reaches outside services through
[adapters](adapters.md) that translate between the contracts and the
service's own API. Switching vendors means rewriting the adapter, not the
business logic or the user interface. See
[Contract-Driven Architecture](contract-driven-architecture.md#from-contracts-to-implementation).

---

## Operational concerns

### Observability

| Capability | Where it's defined |
|------------|--------------------|
| Tracing a request and everything it causes, with W3C `traceparent` | [HTTP conventions](../conventions/http.md#tracing-a-request), [Events](inter-domain-communication.md#distributed-tracing) |
| One record's events across domains | [Events](inter-domain-communication.md#cross-domain-correlation) |
| Audit trail built from events | [Audit trail pattern](../patterns/audit-trail.md) |
| A domain's metrics, such as how many items are waiting | Declared in its metrics contract and served by the platform ([Metric](../administer/configuring.md#add-a-metric)) |

### Configuration management

If the people who run the system need to change something, it's
configuration; if only a developer would, it's code.

Settings that change without new code are contract data: a domain's config
catalogs ([config-managed resources](../conventions/resources.md#config-managed-resources)),
[SLA types](behavioral-contract-dsl.md#sla-types),
[rulesets](rules-contracts.md) and [registries](contract-metadata.md). Change
them with an [overlay](../guides/overlay-guide.md) at build, or as a `${NAME}`
placeholder that each environment's env file fills in at
[release](build-and-release.md#7-release). Either way the change is a file
under version control, validated with the rest of the contracts.

Config catalogs can also change at runtime: a deploy seeds their entries,
marked `source: system`, and from then on they're changed through the API
like any other record, beside records created there (`source: user`).

### Security

**Data classification:** a field holding sensitive data says what kind with
`dataClassification` in its domain's [annotation file](contract-metadata.md#annotation-properties),
where validation checks the values and the Explorer and generated clients
read them. How those fields are protected, such as encryption and masking in
logs, is up to the deployment.

Signing in and authorization are in the
[security conventions](../conventions/security.md). How each API declares the
sign-in it requires is in
[API security declarations](identity-access.md#api-security-declarations).

### Reliability

Errors and idempotency are in the [HTTP conventions](../conventions/http.md).
How an action and the calls it makes succeed or fail together is in
[Function model](behavioral-contract-dsl.md#function-model).

---

## Quality attributes index

| Quality attribute | Location |
|-------------------|----------|
| **Reliability** | |
| Errors, idempotency | [HTTP conventions](../conventions/http.md) |
| **Security** | |
| Signing in, authorization | [Security conventions](../conventions/security.md) |
| Data classification | [Contract Metadata](contract-metadata.md#annotation-properties) |
| **Performance** | |
| Pagination | [Resources conventions](../conventions/resources.md#list-endpoints) |
| **Observability** | |
| Tracing, metrics | [Observability](#observability) (this page) |
| **Compliance** | |
| Where a field's or rule's requirement comes from | [Contract Metadata](contract-metadata.md) |
| **Interoperability** | |
| Changes that keep clients working | [HTTP conventions](../conventions/http.md#changing-an-api) |
| Vendor independence | [Contract-Driven Architecture](contract-driven-architecture.md) |
| **Maintainability** | |
| Configuration management | [Configuration Management](#configuration-management) (this page) |
| Schema patterns | [Resources conventions](../conventions/resources.md#schema-patterns) |
| OpenAPI extensions (`x-` extensions) | [Extensions conventions](../conventions/extensions.md) |
