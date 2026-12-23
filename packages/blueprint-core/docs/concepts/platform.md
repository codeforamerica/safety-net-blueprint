---
description: "The infrastructure every contract set shares: the event log, registries, metrics and timers."
---

# Platform (Cross-Cutting)

## Overview

The platform domain is the infrastructure every contract set shares, whatever
its programs and domains: one log of every event every domain sends, the
named, citable entries — regulatory policies, design patterns — the contracts
declare, the measures they define over each domain's records, and the events
that ask for a timer. It owns no business process and
no lifecycle. Everything with business meaning, such as transcripts or
suggestions, is a context in a package of its own, which a set includes by
depending on it; the platform is what is left when every context is taken away.

## What every contract set gets

1. Every event any domain sends lands in one log, in the order it happened.
   Anyone can read it, narrow it to one record or one causal chain, or follow it
   as it happens. An event from outside the contracts — an adapter reporting a
   result — can be published to it.
2. Every registry the contracts declare can be read by the domain that owns it
   and its type: which registries there are, the entries of one, and a single
   entry. A new registry is readable the moment a file declares it, with no
   endpoint written for it.
3. Every metric the contracts declare is computed when it's read, by the domain
   that declares it and its id, from that domain's records. A metric lists its
   dimensions, the fields it can be filtered and grouped by, and a request
   naming any other field is refused.
4. Any state machine can ask for a time-based callback — a deadline, a
   reminder, an expiry — and cancel one, whatever domains the set includes. The
   request and the cancellation are events; the timer service that answers
   them is the state's own. See [Timers](timers.md).

## Entity model

### Event

A record that something happened, in the CloudEvents envelope: which domain
sent it, about which record, when, caused by what, and as part of which trace.
An event is never changed after it is written, and is not a resource with a
lifecycle — it carries no timestamps of the store's own. Recording what
happened, rather than current state, is what lets a reader reconstruct a causal
chain across domains after the fact.

### Registry entry

A named entry of a declared type — a policy citation, a design pattern — with a
description and whatever fields its type defines. Entries live in registry
files; the platform serves them and never stores them, so the contracts are the
only place an entry is written and the only place one changes.

A registry is a domain's list: the domain that owns it publishes it, and anyone
can read it. Its type is a name in that domain, so two domains can each have a
`terms` registry that means different things. Annotations cite their own
domain's registries, or another domain's that they list in `registryDomains`
(`platform: [policies]`).

### Metric

A measure a domain declares in a metrics file — a count, a ratio of two counts,
or the median time between two events — with its targets. The platform computes
it from the records it counts when it's read, and stores nothing. A metric's id
is a name in its domain, as a registry's type is.

A metric's `dimensions` are the fields of the records it counts that a caller
can filter it by (`q`) and group it by (`groupBy`), such as a task's `queueId`
and `programType`. dbt's MetricFlow, Cube and Looker declare the dimensions a
measure can be sliced by in the same way, and refuse a query naming any other
field; validation checks that each is a field of every collection the metric
counts.

## Domain events

The platform sends none of its own. Publishing an event to the log is the event:
it does not also send an event about the event.

## Contract artifacts

All in the framework's `domains/platform/`.

| Artifact | File |
|---|---|
| API — the event log | `platform-events-openapi.yaml` |
| API — registries, read by domain and type | `platform-registries-openapi.yaml` |
| API — metrics, read by domain and id | `platform-metrics-openapi.yaml` |
| Events — requesting and canceling a timer | `platform-timers-asyncapi.yaml` |

A set's own registry files — `*-registry-{type}.yaml`, in any domain — are what
the registries API serves, and its metrics files — `*-metrics.yaml` — are what
the metrics API computes.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [The event log belongs to the framework](../decisions/platform-0001-the-event-log-belongs-to-the-framework.md) | Every set gets it; no set declares its own |
| 2 | [Registries are served from their files](../decisions/platform-0002-registries-are-served-from-their-files.md) | One generic API for every registry type, nothing stored |
| 3 | [The platform is infrastructure only](../decisions/platform-0003-the-platform-is-infrastructure-only.md) | Anything with business meaning is a context in a package of its own, which a set depends on |
| 4 | [Metrics are served by the platform](../decisions/platform-0004-metrics-are-served-by-the-platform.md) | One generic API computing every domain's metrics, filtered and grouped by each metric's declared dimensions |

## Customization

| Element | Reason | Decision |
|---|---|---|
| One event log for every domain | Following a causal chain across domains depends on it | [Decision 1](../decisions/platform-0001-the-event-log-belongs-to-the-framework.md) |
| Registries read from their files | An entry has one source; a stored copy would drift | [Decision 2](../decisions/platform-0002-registries-are-served-from-their-files.md) |
| Metrics computed by one API | Each domain's API would repeat the same endpoints | [Decision 4](../decisions/platform-0004-metrics-are-served-by-the-platform.md) |

### Event types

An event's type is the same in every deployment. A state deploying alongside
other systems on a shared bus tells its events apart by their CloudEvents
`source`: it gives the URL its events are from once, as `events.source` in its
set's `blueprint.yaml` ([Settings](../guides/contract-sets.md#settings)), and
each event's source is that followed by its context (`https://dss.ca.gov/intake`).

### Registries

A set adds a registry, or entries to an existing one, with a registry file of
its own that declares the domain whose list it is: its own domain's for a new
one, or a package's domain to fill a list the package left open, as the harness
adds a provider to transcription's `transcription-services`.

### Metrics

A set adds metrics with a metrics file in the domain whose records they count,
and lists each one's dimensions. It changes a package's metrics with overlays,
targeting a metric by its id.

### Contexts in packages

A set includes a context, such as transcription, by depending on its package,
and gets nothing of the ones it doesn't. It adds to the context with files of
its own, and changes it with overlays, as it does any other. See
[Decision 3](../decisions/platform-0003-the-platform-is-infrastructure-only.md).

## Out of scope

- **Search** — a contract set's own concern; see [Search](../../../safety-net-contracts/docs/search-architecture.md).
- **Identity and access** — see [Identity & Access](identity-access.md).
- **Contexts such as transcription and decision support** — each in a package
  of its own; see [Transcription](../../../transcription/docs/transcription.md),
  [Decision Support](../../../decision-support/docs/decision-support.md) and
  [AI Services](../../../../docs/architecture/cross-cutting/ai-services.md).

## Capability coverage

| Capability | Industry standard | Blueprint status |
|---|---|---|
| A cross-domain event log | Event stores and audit trails in case management platforms | partial — read, narrowed, streamed and published; retention is the implementation's |
| Reference data by type | Lookup tables and reference data services | partial — read-only, from the contracts |
| Operational metrics | Semantic layers (dbt MetricFlow, Cube) and monitoring tools | partial — computed on request from the records held; no stored history |

## References

- [CloudEvents 1.0](https://cloudevents.io/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [Inter-Domain Communication](inter-domain-communication.md)
- [Communication](../../../safety-net-contracts/docs/communication-architecture.md)
