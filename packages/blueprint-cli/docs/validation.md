---
description: "Run blueprint-validate on a build or a release, and read what it reports."
---

# Validation Guide

## Quick Start

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
npx blueprint-validate --spec=./build
```

The build validates the set as it builds it, and [`blueprint-release`](../../blueprint-core/docs/concepts/build-and-release.md#7-release) validates each release. Run `blueprint-validate` to check a build or release on its own, such as one made somewhere else. For what the build and release do, see [Contracts Build and Validation Pipeline](contracts-pipeline.md).

## How Validation Works

Validation runs against a build or a release of a [contract set](../../blueprint-core/docs/guides/contract-sets.md), not the contracts as written. Contracts name the framework's files by URL (such as `https://contracts.codeforamerica.org/core/components/parameters.yaml#/LimitParam`), and the build is what brings those files into the set and turns the URLs into relative paths. It's also what applies the set's [overlays](../../blueprint-core/docs/guides/overlay-guide.md), so checking the build checks the contracts as they'll be used.

`blueprint-validate` checks every contract in one pass, with `blueprint-core`'s validator, since many checks read across contracts. What it checks, and every rule it reports with what it means and how to fix it, is in blueprint-core's [Validation](../../blueprint-core/docs/concepts/validation.md) reference.

Every finding says where it is: its document's path, then `#` and a JSON Pointer into the document. The report names each document once, and shows the pointer after each finding's rule:

```
  ✗ …/tickets-metrics.yaml
      error   unknown-metric-dimension (at /metrics/0/dimensions/1): Metric m lists dimension "region", …
```

`blueprint-validate` exits 1 when there's an error; a warning doesn't fail it. `--brief` prints only the counts, and `--routing=FILE` also checks an environment's routing file against the contracts.

## Validating with overlays

Overlays are applied by the build, so build with them, then validate the build or a release of it:

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
npx blueprint-validate --spec=./release/local
```

## Adding Checks

Add checks of your own as a package's validator, which `blueprint-validate` runs with the framework's. See [Contract Types](../../blueprint-core/docs/guides/contract-types.md#checks-across-contracts).

---

## Automatic Validation

The contracts are validated when they're built (`blueprint-build`) and again when the build is released (`blueprint-release`), which writes nothing if there's an error. The mock server runs only a release, so it doesn't validate the contracts again; when it starts, it checks its seed data against their schemas. Skip that check with `SKIP_VALIDATION=true`.

---

## CI/CD

See [CI/CD for Backend](ci-cd-backend.md) for running these checks in CI.
