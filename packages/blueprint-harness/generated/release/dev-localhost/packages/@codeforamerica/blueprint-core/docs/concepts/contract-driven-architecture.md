---
description: "Which contracts a domain needs, and how they let each part of a system be built, tested and replaced on its own."
---

# Contract-Driven Architecture

A system built from contracts has each part built to match the
[contracts](contracts.md), not the other parts. A part can then be built
before the parts it relies on exist, tested against a stand-in, and replaced
by another that meets the same contracts. This page says which contracts a
[domain](domains.md) needs for that, and how a team gets from contracts to a
running system. [Architecture Philosophy](architecture-philosophy.md) explains
why the blueprint is built this way.

## Contract artifacts

What a domain needs depends on whether it's mostly data or mostly behavior.

**A data-shaped domain** keeps records, and creating, reading, updating,
deleting and listing them is its whole interface, such as a domain of
customer contacts or stored documents. It needs one contract:

- **OpenAPI document:** its resources' schemas, its requests and their
  parameters. The build adds the events every resource sends when it's
  created, updated or deleted.

A record looks the same whether it's stored in PostgreSQL, a vendor's product
or an older system, so this kind of domain is straightforward to move between
backends.

**A behavior-shaped domain** enforces a process: records move through states,
only some people may move them, and other things happen as a result, such as
a support ticket being resolved, or a payment going to review. Its value is in
what it enforces, which a plain CRUD interface would lose. It needs:

- **OpenAPI document:** its resources, as above.
- **[State machine](behavioral-contract-dsl.md):** the states each resource
  moves through, its actions, each of which becomes a request
  (`POST /tickets/{ticketId}/resolve`), who may take each one, how it reacts
  to events, and the events it sends.

It may also have:

- **[Rules](rules-contracts.md):** how it makes a decision, such as a
  ticket's priority.
- **[SLA types](behavioral-contract-dsl.md#sla-types):** deadlines on a record, with the conditions that start, pause,
  resume, complete and reset them.
- **[Metrics](../administer/configuring.md#add-a-metric):** what to measure, such as how many tickets
  are open, served by the platform.
- **[Compositions](resource-composition.md):** several resources read and
  changed as one.

Either kind of domain can have [annotations](contract-metadata.md), notes on
its elements such as where a requirement comes from, and
[registries](contract-metadata.md) they cite.
[Scenarios](scenarios.md) show its parts working together, and run as tests.
[Contracts](contracts.md#how-contracts-connect) explains how these refer to
each other, and [Contract types](../guides/contract-types.md) how to add a
kind of your own.

All of them are YAML files checked by schemas and validators, so they can be reviewed in
a diff and validated together, and changed with an
[overlay](../guides/overlay-guide.md) rather than edited.

## From contracts to implementation

A domain's service is whatever answers its requests and sends its events as
its contracts say. It can be built in any language, on any product. The
contracts say **what must happen**, not how: when a state machine says these
steps run when a ticket is resolved, that's a required outcome, not code the
service has to execute. How the service meets it depends on what it's built
on:

- **A workflow or rules product** handles states, guards and timers itself.
  The contracts are configuration requirements for the product, and a thin
  layer translates between the contracts' requests and the product's API.
- **A plain backend,** a database and application code, enforces the
  contracts itself: checking transitions and guards, running the steps,
  tracking SLA deadlines.
- **A mix of the two,** the product handling some parts, such as states and
  timers, and the service the rest.

A service reaches an outside system, such as a vendor's API, through an
[adapter](adapters.md): an interface the contracts define, which the adapter
implements for one vendor. Switching vendors means rewriting the adapter, not
the logic or the user interface that depend on it.

The contracts also work as a checklist for choosing a product: can it support
these transitions, these guards, these deadlines? If it can't, you know before
you buy.

### Development to production

During development, user interfaces and other services work against the
[mock server](../../../blueprint-mock-server/docs/mock-server.md), which
answers as the contracts say. When a real service is ready,
[routing](routing.md) sends that domain's requests to it, one environment at a
time, while the mock answers for the domains that aren't ready yet:

```
Development:
  [User interface] → [Mock server]

Partway:
  [User interface] → tickets → [Tickets service] → [Vendor product]
                   → others  → [Mock server]

Production:
  [User interface] → [Each domain's service]
```

Nothing in the user interface changes, since it was built against the
contracts, not the mock.

The steps:

1. **Develop** user interfaces against the mock server.
2. **Evaluate** products against the contracts.
3. **Build** each domain's service, and an adapter for each outside system.
4. **Test** it by running the domain's [scenarios](scenarios.md) against it,
   with any tool that runs Arazzo. A scenario that tells the mock server how
   to answer for a part that doesn't exist yet runs against the mock only.
5. **Route** the domain's requests to the service in each environment.

The mock server is for development and testing; it isn't meant to serve real
users. See [Build and Release](build-and-release.md) for how each
environment's addresses and routing are set.

## Limits

- **The mock and a real service can differ** where the contracts don't say:
  concurrency, timing, load, and how errors surface under them. Scenarios
  check what the contracts describe; anything else needs tests of its own.
- **A real service can drift from its contracts** over time. Running the
  scenarios against it on every change keeps drift visible.
- **Not every process fits a state machine.** A free-form collaborative
  process may be better served by a plain REST API with its logic in the
  service.
