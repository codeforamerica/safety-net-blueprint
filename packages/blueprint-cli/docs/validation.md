---
description: "Run validation, what each check looks for, and how to fix what it reports."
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

`blueprint-validate` checks every contract in one pass, with `blueprint-core`'s validator, since many checks read across contracts. Among them:

1. **Schema conformance** — every contract matches its schema (`schema-conformance`). An OpenAPI document is checked against the OpenAPI Initiative's JSON Schema for OpenAPI 3.1, and any other contract against the schema its `$schema` names. Inline examples match their schemas (`invalid-example`)
2. **API conventions** — the [conventions](../../blueprint-core/docs/conventions/README.md) for APIs, such as list endpoints' paging and a create answering `201`: see [API conventions](#api-conventions)
3. **References** — every reference names something that is actually there:
   - fragment refs resolve within their own document (no dangling `#/components/...` pointers)
   - a `$ref` to another file names a document in the contract set: a path
     missing a directory segment is an error, not a reference that quietly
     does nothing. A `$ref` to a URL names the file a package gives that URL,
     or a schema by its `$id`
   - `x-relationship.resource` names a schema in the set. One that names
     nothing would do nothing: the field would stay a plain ID that nothing
     can expand or follow. So it's an error
   - a writable field named `…Id` that holds a uuid declares `x-relationship`.
     Without it, nothing can follow the link or check the record it names
     exists. Ids that point outside the set are plain strings, such as a
     shipping carrier's tracking number, and fields that are `readOnly` or
     [`x-derived`](../../blueprint-core/docs/conventions/extensions.md#x-derived)
     are set by the server, so neither is checked. A uuid that names something
     outside the set declares `resource: External`
4. **Across contracts** — annotations, state machines, compositions, SLA types and metrics against the APIs they name: see [Field references across contracts](#field-references-across-contracts)

Every finding says where it is: its document's path, then `#` and a JSON Pointer into the document. The report names each document once, and shows the pointer after each finding's rule:

```
  ✗ …/tickets-metrics.yaml
      error   unknown-metric-dimension (at /metrics/0/dimensions/1): Metric m lists dimension "region", …
```

`blueprint-validate` exits 1 when there's an error. `--brief` prints only the counts, and `--routing=FILE` also checks an environment's routing file against the contracts.

## Validating with overlays

Overlays are applied by the build, so build with them, then validate the build or a release of it:

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
npx blueprint-validate --spec=./release/local
```

## API conventions

List endpoints must have:
- `SearchQueryParam` or `q` parameter
- `LimitParam` or `limit` parameter
- `OffsetParam` or `offset` parameter
- Response with `items`, `total`, `limit`, `offset`

POST/PATCH must have a request body. A POST that creates a record answers `201`, a DELETE answers `204`, a GET of one record handles `404`, and an `operationId` is camelCase. A `400`, `404` or `500` response that doesn't use the shared response `$ref` is a warning.

---

## Common Errors

An example under `components.examples` is checked against the schema its name gives: `TicketExample1` is a `Ticket`.

### Property the schema doesn't have

```
error   invalid-example (at /components/examples/TicketExample7): Example 'TicketExample7': must NOT have unevaluated properties
```

**Fix:** Remove the property from the example, or add it to the schema. (A schema with `additionalProperties: false` says `must NOT have additional properties`.)

### Missing required property

```
error   invalid-example (at /components/examples/TicketExample8): Example 'TicketExample8': must have required property 'name'
```

**Fix:** Add the missing field to the example.

### Wrong type

```
error   invalid-example (at /components/examples/TicketExample9): Example 'TicketExample9'/name: must be string
```

**Fix:** Use the type the schema declares (`"Printer jam"`, not `42`).

### Value not in the enum

```
error   invalid-example (at /components/examples/TicketExample9): Example 'TicketExample9'/status: must be one of open, resolved
```

**Fix:** Use one of the values listed.

---

## Adding Checks

Add checks of your own as a package's validator, which `blueprint-validate` runs with the framework's. See [Contract Types](../../blueprint-core/docs/guides/contract-types.md#checks-across-contracts).

---

## Automatic Validation

The contracts are validated when they're built (`blueprint-build`) and again when the build is released (`blueprint-release`), which writes nothing if there's an error. The mock server runs only a release, so it doesn't validate the contracts again; when it starts, it checks its seed data against their schemas. Skip that check with `SKIP_VALIDATION=true`.

---

## Schemas, Types and Extensions

Every contract that names a schema is checked against it, and the build checks how it names it:

- `$schema` names the schema by its URL, such as `https://contracts.codeforamerica.org/core/schemas/state-machine-schema.yaml`; a file name alone is an error giving the URL to use
- A contract naming a package's own schema is type `custom`, checked against that schema, and belongs to a domain the set defines; a package schema may extend only the framework's registry or config schema (`extends-unsupported`). See [Contract Types](../../blueprint-core/docs/guides/contract-types.md)
- Every `x-` extension a contract has matches its definition in the framework's [`defs/extensions.yaml`](../../blueprint-core/base-contracts/defs/extensions.yaml) (`extension-shape`)
- No two files have one URL, such as two schemas declaring the same `$id` (`duplicate-url`)
- An OpenAPI document or a state machine whose content can't be read as one is an error on that file, and validation goes on to report everything else (`unreadable-model`)
- Every installed package's validators run, and each finding shows the package's name before its rule, such as `@your-org/tickets/duplicate-label`. A validator whose command can't be run, exits with an error or writes something that isn't a list of findings, or that reports on a contract that isn't of its own package's types, is an error on its package's `blueprint.yaml` (`validator-failed`, `validator-out-of-scope` and the like). See [Contract Types](../../blueprint-core/docs/guides/contract-types.md#checks-across-contracts)
- A package's `package.json` `files` publishes its `blueprint.yaml`, its sources and the files its validators run, reading `files` as npm does, patterns and `!` included (`unpublished-file`). See [Contract Packages](../../blueprint-core/docs/guides/contract-packages.md#writing-a-package)

---

## Field references across contracts

Several kinds of contract name an API's schema fields as text, so a field renamed in one contract and not the others would fail only when it runs. These checks catch mismatches after overlays are applied. See [Cross-Artifact Impact of Field Renames](../../blueprint-core/docs/guides/overlay-guide.md#cross-artifact-impact-of-field-renames) for a checklist.

### State Machine Validation

**Within-file consistency:**
- Transition `from`/`to` states are declared in the machine's `states` list
- Guard condition IDs reference declared guards (in the file, or the framework's)
- String-form `call:` IDs reference declared procedures or actions
- No duplicate state, action, procedure, or guard IDs
- `$params.field` references in procedures match declared `parameters:`
- Actor roles are roles the set has: the values of its `RoleType` enum (see [Roles in state machines](../../blueprint-core/docs/concepts/identity-access.md#roles-in-state-machines))

**Against other contracts:**
- Machine `object:` names exist in the built spec
- Context `from:` paths resolve to known API endpoints
- `$variable.field` references in all string values exist on the bound schema
- String literals in CEL enum comparisons are valid values for the field
- `set: {field:}` steps target fields that exist on the machine object schema
- `call: {METHOD: path}` paths exist in the built spec

### Composition Validation

- `bind:` field names exist on the referenced resource schema
- `fields:` array entries exist on the referenced resource schema

### Annotation Validation

Each `schema:` key (e.g. `ticket.comments[].body`) resolves to a field that exists on the referenced resource schema.

### SLA Type and Metrics Validation

[SLA type](../../blueprint-core/docs/concepts/behavioral-contract-dsl.md#sla-types) conditions (`autoAssignWhen`, `pauseWhen` and the rest) and metric `filter` expressions are CEL that parses, read the record through its variable (`object` in an SLA condition, `item` in a filter), and read only fields that exist on the target resource schema.

---

## CI/CD

See [CI/CD for Backend](ci-cd-backend.md) for running these checks in CI.
