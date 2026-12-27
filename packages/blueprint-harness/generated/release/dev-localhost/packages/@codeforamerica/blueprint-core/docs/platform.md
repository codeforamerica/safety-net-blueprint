---
description: "The infrastructure every contract set shares: the event log, registries, metrics and timers."
---

# Platform

The platform is a [domain](concepts/domains.md) the framework gives every
[contract set](guides/contract-sets.md), whatever other domains it has. It
serves three things: one log of every [event](concepts/inter-domain-communication.md)
every domain sends; the [registries](#registry-entry) the contracts declare,
named lists of entries that other contracts cite, such as the transcription
services a transcript may name; and the [metrics](#metric) the contracts
define over each domain's records. It also defines the events that ask for a
[timer](concepts/timers.md), and the [procedures](concepts/behavioral-contract-dsl.md#function-model),
named step sequences any state machine can call, that send them. It has no business process and
no lifecycle of its own. Anything with business meaning, such as transcripts
or suggestions, is a domain in a [package](guides/contract-packages.md) of
its own, which a set includes by depending on it.

## What every contract set gets

1. Every event any domain sends goes into one log, in the order it happened.
   Anyone can read it, narrow it to one record or one chain of causes, or
   follow it as it happens. An event from outside the contracts, such as an
   [adapter](concepts/adapters.md) reporting a result, can be published to it.
2. Every registry the contracts declare can be read by the domain that owns it
   and its type: which registries there are, the entries of one, and a single
   entry. A new registry can be read as soon as a file declares it, with no
   endpoint written for it.
3. Every metric the contracts declare is computed when it's read, by the
   domain that declares it and its id, from that domain's records. A metric
   lists its dimensions, the fields it can be filtered and grouped by, and a
   request naming any other field is refused.
4. Any state machine can ask for a callback at a later time, such as a
   deadline, a reminder or an expiry, and cancel one, whatever domains the set
   includes. The request and the cancellation are events; you provide the
   timer service that answers them. See [Timers](concepts/timers.md).

### Event

A record that something happened, in the [CloudEvents](https://cloudevents.io/)
envelope: which domain sent it, about which record, when, what caused it, and
as part of which trace. An event is never changed after it's written, and
isn't a resource with a lifecycle. Because it records what happened, rather than current state, a reader can
follow a chain of causes across domains afterward.

The platform sends no events of its own. Publishing an event to the log is the
event: it doesn't also send an event about the event.

An event's type is the same in every deployment. When your system shares an
event bus with other systems, its events are told apart by their CloudEvents
`source`: give the URL your events are from once, as `events.source` in the
set's `blueprint.yaml` ([Settings](guides/contract-sets.md#settings)),
ending in `/` (`https://example.com/`), and each event's source is that URL
followed by its domain (`https://example.com/tickets`). Without it, an event's source is its domain
alone (`/tickets`).

### Registry entry

A named entry of a declared type, such as one transcription service, with a
description and whatever fields its type defines. Entries are kept in
registry files; the platform serves them and never stores them, so the
contracts are the only place an entry is written and the only place one
changes.

A registry is a domain's list: the domain that owns it publishes it, and
anyone can read it. Its type is a name in that domain, so two domains can each
have a `terms` registry that means different things.
[Annotations](concepts/contract-metadata.md) cite their own domain's registries, or
another domain's that they list in `registryDomains`
(`transcription: [transcription-services]`).

A set adds a registry, or entries to an existing one, with a registry file of
its own that names the domain whose list it is: its own domain for a new one,
or a package's domain to add to the package's list. For example,
the [transcription package](../../transcription/README.md), which keeps
transcripts of conversations, lists the speech-to-text services a transcript
may name in a `transcription-services` registry; a set adds a service with a
file of its own:

```yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
domain: transcription
type: transcription-services
entries:
  my-speech-service:
    description: The speech-to-text service we run ourselves.
```

### Metric

A measure a domain declares in a metrics file, such as a count, a ratio of
two counts, or the median time between two events, with its targets. The
platform computes it from the records it counts when it's read, and stores
nothing. A metric's id is a name in its domain, as a registry's type is.

A metric's `dimensions` are the fields of the records it counts that a caller
can filter it by (`q`) and group it by (`groupBy`), such as a ticket's
`status` and `priority`. Validation checks that each is a field of every
collection the metric counts.

A set adds metrics with a metrics file in the domain whose records they
count, and lists each one's dimensions. It changes a package's metrics with
[overlays](guides/overlay-guide.md), targeting a metric by its id.

## Domains in packages

A set includes a domain such as transcription by depending on its package,
and gets nothing of the ones it doesn't. It adds to that domain with files of
its own, and changes it with overlays, as it does any other. See
[the platform is infrastructure only](decisions/platform-0003-the-platform-is-infrastructure-only.md).

Identity and access isn't part of the platform: see
[Identity and Access](concepts/identity-access.md).

## Contract artifacts

All in the framework's `base-contracts/domains/platform/`.

| Artifact | File |
|---|---|
| API: the event log | `platform-events-openapi.yaml` |
| API: registries, read by domain and type | `platform-registries-openapi.yaml` |
| API: metrics, read by domain and id | `platform-metrics-openapi.yaml` |
| Events: requesting and canceling a timer | `platform-timers-asyncapi.yaml` |
| Procedures for requesting and canceling a timer | `platform-state-machine.yaml` |

A set's own registry files, in any domain, are what the registries API
serves. A file is a registry because its `$schema` names the registry schema;
naming it `{domain}-registry-{type}.yaml` is a convention. Its metrics files,
`*-metrics.yaml`, are what the metrics API computes.

Every environment's release needs the platform's address, `PLATFORM_URL`, in
its env file, beside each domain's ([Release](concepts/build-and-release.md#7-release)).

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [The event log belongs to the framework](decisions/platform-0001-the-event-log-belongs-to-the-framework.md) | Every set gets it; no set declares its own, so a chain of causes can be followed across domains |
| 2 | [Registries are served from their files](decisions/platform-0002-registries-are-served-from-their-files.md) | One API for every registry type, nothing stored, so an entry has one source |
| 3 | [The platform is infrastructure only](decisions/platform-0003-the-platform-is-infrastructure-only.md) | Anything with business meaning is a domain in a package of its own, which a set depends on |
| 4 | [Metrics are served by the platform](decisions/platform-0004-metrics-are-served-by-the-platform.md) | One API computing every domain's metrics, filtered and grouped by each metric's declared dimensions |

## References

- [CloudEvents 1.0](https://cloudevents.io/)
- dbt's [MetricFlow](https://docs.getdbt.com/docs/build/about-metricflow) and
  [Cube](https://cube.dev/docs/product/data-modeling/concepts), semantic layers
  that declare the dimensions a measure can be grouped by, as a metric's
  `dimensions` do
- [W3C Trace Context](https://www.w3.org/TR/trace-context/)
- [Events](concepts/inter-domain-communication.md)
- [Transcription](../../transcription/docs/transcription.md) and
  [Decision Support](../../decision-support/docs/decision-support.md), two
  domains in packages of their own
