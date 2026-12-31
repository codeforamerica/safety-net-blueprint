---
description: "Name where your events come from, add registries and metrics, change a package's targets, and set the platform's address."
---

# Configure the platform

You set up the platform's event log, registries and metrics with files in your
project. To change a package's files, use [overlays](../guides/overlay-guide.md).

## Name where your events come from

Do this when your events share an event bus with other systems, so they can
tell which system sent each one.

1. In your project's `blueprint.yaml` ([Settings](../guides/contract-sets.md#settings)):

   ```yaml
   events:
     source: https://example.gov/   # each event's source becomes https://example.gov/intake, not /intake
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

## Add a registry

A registry is a read-only lookup list apps can read through the API, such as
the policies your forms cite. Use one instead of an enum or `oneOf` when each
entry has fields of its own.

1. In your project's contracts folder, create `DOMAIN-registry-TYPE.yaml`:

   ```yaml
   # platform-registry-policies.yaml
   $schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
   domain: platform   # an existing domain and type add to that list;
   type: policies     # new ones start a list of your own
   entries:
     state-residency-proof:
       citation: "State Admin. Code § 12.3"
       citationUrl: "https://example.gov/admin-code/12.3"
       description: An applicant shows proof that they live in the state.
       programs: [snap]
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

Your [annotations](../concepts/contract-metadata.md) can then cite the
entries. A domain's annotations cite its own registries, and another domain's
that it lists under `registryDomains`.

## Add a metric

A metric is a key performance indicator the platform calculates from your
records each time it's read, so apps get the same current number with no code
of their own.

1. In your project's contracts folder, create `DOMAIN-metrics.yaml`:

   ```yaml
   # intake-metrics.yaml
   $schema: https://contracts.codeforamerica.org/core/schemas/metrics-schema.yaml
   domain: intake
   metrics:
     - id: applications_in_review
       name: Applications in review
       description: How many applications are waiting for a decision.
       aggregate: count   # or ratio; duration, the median time between two events; or median, the median of a value
       source:
         collection: applications
         filter: item.status == "under_review"
       dimensions: [channel]   # fields callers filter by (q) and group by (groupBy); the build checks they exist
   ```

   For a ratio, a duration or a median, see the
   [metrics schema](../../base-contracts/schemas/metrics-schema.yaml). A
   median works out a value from each record, such as how long after a line
   ended it was published:

   ```yaml
   - id: transcription_time
     name: Transcription time
     description: How long after someone stops speaking their line appears.
     aggregate: median
     source:
       collection: events
       filter: item.type == "transcription.session.line_finished"
     value: timestamp(item.time) - timestamp(item.data.endedAt)   # a number, or a duration in seconds
   ```
1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

## Change a package's targets

Do this when your targets differ from the package's.

1. In your project's `overlays` folder, create a file:

   ```yaml
   # intake-targets.yaml
   overlay: 1.0.0
   info:
     title: Intake targets
     version: 1.0.0
   x-domain: intake
   actions:
     - target: $.metrics[?(@.id == 'application_processing_time')].targets
       replace:   # swaps the package's targets; update would add to them
         - stat: p50
           operator: <
           amount: 30   # the package's is 25
           unit: days
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
   ```

## Set the platform's address

Each environment needs the platform's URL. Release stops without it.

1. In each environment's `.env` file
   ([Release](../concepts/build-and-release.md#7-release)):

   ```bash
   # environments/staging/.env
   PLATFORM_URL=https://api.example.gov/platform
   ```

1. Release the environment:

   ```bash
   npx blueprint-release --spec=./build --out=./release --environment=environments/staging
   ```

## References

- [CloudEvents 1.0](https://cloudevents.io/) and
  [W3C Trace Context](https://www.w3.org/TR/trace-context/): the event
  envelope
- dbt's [MetricFlow](https://docs.getdbt.com/docs/build/about-metricflow) and
  [Cube](https://cube.dev/docs/product/data-modeling/concepts): semantic
  layers that declare the dimensions a measure can be grouped by, as a
  metric's `dimensions` do
