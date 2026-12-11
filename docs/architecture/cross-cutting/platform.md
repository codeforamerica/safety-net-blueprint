# Platform (Cross-Cutting)

> **Status: built.** The platform domain's contracts are in the framework's base
> contracts (`blueprint-core/base-contracts/domains/platform/`), and every
> contract set gets them.

See [Contract-Driven Architecture](../contract-driven-architecture.md) for the
contract approach, and the [contract files conventions](../../conventions/contract-files.yaml)
for how framework files sit beside a set's own.

## Overview

The platform domain is the infrastructure every contract set shares, whatever
its programs and domains: one log of every event every domain sends, the
named, citable entries — regulatory policies, design patterns — the contracts
declare, the measures they define over each domain's records, and the events
that ask for a timer. It owns no business process and
no lifecycle. Everything else the framework provides belongs to a business
domain — transcripts to communication,
suggestions to decision support — and comes as a capability a set opts into;
the platform is what is left when every domain is taken away.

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
| 1 | [The event log belongs to the framework](#decision-1-the-event-log-belongs-to-the-framework) | Every set gets it; no set declares its own |
| 2 | [Registries are served from their files](#decision-2-registries-are-served-from-their-files) | One generic API for every registry type, nothing stored |
| 3 | [The platform is infrastructure only](#decision-3-the-platform-is-infrastructure-only) | The framework's other contracts belong to business domains, and a set opts into them one capability at a time |
| 4 | [Metrics are served by the platform](#decision-4-metrics-are-served-by-the-platform) | One generic API computing every domain's metrics, filtered and grouped by each metric's declared dimensions |

### Decision 1: The event log belongs to the framework

**Status:** Decided: B

**What's being decided:** Every domain's events have to be readable in one
place for a causal chain to be followed across domains, so where the log's
contract lives decides whether every set has the same one.

**Considerations:**
- A log each set declares for itself drifts: filters, paging and streaming
  would differ from set to set, and so would every client reading them.
- Every set needs it; none has a reason to change its shape.

**Options:**
- **(A)** Each contract set declares its own event log API.
- **(B) ✓** The framework provides it in the base contracts, and a set declaring
  the same routes is refused as a duplicate.

### Decision 2: Registries are served from their files

**Status:** Decided: B

**What's being decided:** Registries are lists the contracts declare — policies,
patterns, services — and how they are read decides whether each new type needs
an API written for it.

**Considerations:**
- Registry types are added often, by any domain; an endpoint per type is work
  that adds nothing.
- An entry has one source of truth — its file — so a stored copy could only
  drift from it.

**Options:**
- **(A)** An API, and a stored collection, per registry type.
- **(B) ✓** One generic API reading every registry file by the domain that owns
  it and its type. Files of one domain's type combine, and an entry id declared
  twice fails at boot.

### Decision 3: The platform is infrastructure only

**Status:** Decided: B

**What's being decided:** The framework provides more than infrastructure —
transcripts, suggestions, and later the calls that extract facts from them — so
where those contracts live, and what a set opts into, decides both their names
and what a set is made to carry.

**Considerations:**
- A transcript or a suggestion has business meaning, a lifecycle and its own
  decisions; the event log and registries have none.
- A domain is an area of meaning the framework and a set both add to: the
  framework's transcripts sit beside a set's notices in communication. A set
  that wants one should not be made to take the other, so the unit a set opts
  into has to be smaller than a domain.
- A domain's name is in every path and event type. Salesforce managed packages
  and ServiceNow scoped applications fix the namespace whoever publishes them
  chooses, so a tool built against one customer's works against another's.
- A domain named for one capability repeats itself in every name
  (`transcription.transcript.created`), and stops fitting when a second
  capability joins it.

**Options:**
- **(A)** Everything the framework provides lives on the platform, with the
  optional parts switched on one by one. One name, but an optional part's
  paths would change if it moved, and a set extending a business area such as
  data exchange would find its half under another name.
- **(B)** Each capability is a framework domain of its own, included whole when
  a set lists it. Opting in is by domain, so a domain can never hold two
  things a set might want apart.
- **(C) ✓** The platform holds only infrastructure, and always comes along.
  Everything else the framework provides belongs to the business domain it
  means something in, whose name the framework fixes and a set adds to but
  never renames. Each framework file declares the capability it belongs to,
  as it declares its domain, and a set lists the capabilities it wants.

**Decision:** A capability's name comes from the files that declare it, as a
domain's does, so a misspelled one is caught by nothing declaring it. What one
capability needs from another is not listed: a reference to a capability the
set has not included fails validation, naming the capability it belongs to.

### Decision 4: Metrics are served by the platform

**Status:** Decided: B

**What's being decided:** Every domain can declare metrics, so where they are
read from decides whether each domain's API has to declare metric endpoints,
and what a caller can filter them by.

**Considerations:**
- Metrics are added by any domain, as registries are; endpoints in each
  domain's API would repeat the same paths and schemas, and drift.
- A filter a metrics API names for itself — a queue, a program — is one
  domain's field, and means nothing for another domain's metrics.
- Prometheus, OpenTelemetry and Datadog label or tag a measure with the
  attributes it can be filtered and grouped by; semantic layers declare them
  with the measure as dimensions ([Metric](#metric)).

**Options:**
- **(A)** Each domain's API declares metric endpoints, with whatever filters its
  metrics need.
- **(B) ✓** One generic API computing every domain's metrics by domain and id.
  Each metric declares its dimensions; `q` and `groupBy` take only those.

## Customization

| Element | Reason | Decision |
|---|---|---|
| One event log for every domain | Following a causal chain across domains depends on it | [Decision 1](#decision-1-the-event-log-belongs-to-the-framework) |
| Registries read from their files | An entry has one source; a stored copy would drift | [Decision 2](#decision-2-registries-are-served-from-their-files) |
| Metrics computed by one API | Each domain's API would repeat the same endpoints | [Decision 4](#decision-4-metrics-are-served-by-the-platform) |

### Event types

An event's type is the same in every deployment. A state deploying alongside
other systems on a shared bus tells its events apart by their CloudEvents
`source`: it gives the URL its events are from once, as `events.source` in its
set's `blueprint.yaml` ([Settings](../../guides/contract-sets.md#settings)), and
each event's source is that followed by its context (`https://dss.ca.gov/intake`).

### Registries

A set adds a registry, or entries to an existing one, with a registry file of
its own that declares the domain whose list it is: its own domain's for a new
one, or a package's domain to fill a list the package left open, as the harness
adds a provider to communication's `transcription-services`.

### Metrics

A set adds metrics with a metrics file in the domain whose records they count,
and lists each one's dimensions. It changes a package's metrics with overlays,
targeting a metric by its id.

### Capabilities

A set lists the framework capabilities it wants in `capabilities` in its
`blueprint.yaml` ([Settings](../../guides/contract-sets.md#settings)), and gets
nothing of the ones it leaves out. It adds to the domains they belong to with
files of its own, and changes them with overlays, as it does any other
domain's. See [Decision 3](#decision-3-the-platform-is-infrastructure-only).

## Out of scope

- **Search** — a contract set's own concern; see [Search](search.md).
- **Identity and access** — see [Identity & Access](identity-access.md).
- **Capabilities such as transcripts and suggestions** — in the business
  domains they belong to; see [Communication: Transcripts](../domains/communication-transcripts.md) and
  [AI Services](ai-services.md).

## Capability coverage

| Capability | Industry standard | Blueprint status |
|---|---|---|
| A cross-domain event log | Event stores and audit trails in case management platforms | partial — read, narrowed, streamed and published; retention is the implementation's |
| Reference data by type | Lookup tables and reference data services | partial — read-only, from the contracts |
| Operational metrics | Semantic layers (dbt MetricFlow, Cube) and monitoring tools | partial — computed on request from the records held; no stored history |

## References

- [CloudEvents 1.0](https://cloudevents.io/)
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [Inter-Domain Communication](../inter-domain-communication.md)
- [Communication](../domains/communication.md)
