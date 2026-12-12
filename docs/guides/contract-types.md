# Contract Types

A contract type is a kind of contract file, such as an OpenAPI document, a state machine, or a registry. The framework defines most of them. A package can also declare a type of its own, or narrow one of two framework types, a registry or a config, for its own entries. This guide covers both.

## Before declaring a type

Use what exists first, in this order:

1. a standard format (OpenAPI, AsyncAPI, JSON Schema, Arazzo, OpenAPI Overlay)
2. one of the framework's contract types
3. a field of your own, or an annotation, on an existing contract

For example, an API's records belong in OpenAPI, and a list of named entries other contracts cite belongs in a registry. Declare a type when many files share a shape that nothing above covers, and code reads them.

## Declaring your own type

A type is one JSON Schema file in your package, in its `schemas/` folder beside the rest of its contracts. Give it a `title`, the name people see, and a `description` that says when to write one.

```yaml
# intake's package: contracts/schemas/checklist-schema.yaml
$schema: "https://json-schema.org/draft/2020-12/schema"
title: Checklist
description: >
  The items someone works through for one task in a domain, such as the
  documents to collect for an application.
type: object
required: [domain, name, items]
properties:
  domain: { type: string }
  name: { type: string }
  items: { type: array, items: { ... } }
```

The schema's URL is your package's `url` from `blueprint.yaml` followed by the file's path, here `https://blueprint.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml`, or the `$id` the schema declares. See [Contract Packages](contract-packages.md#naming-files-by-url).

A contract of the type names that URL in full in `$schema`, and says which domain it belongs to:

```yaml
# a set's contracts: domains/intake/intake-document-checklist.yaml
$schema: https://blueprint.codeforamerica.org/harness/intake/schemas/checklist-schema.yaml
domain: intake
name: Application documents
items:
  - id: identity
    label: Proof of identity for the person applying
```

The framework gives such a contract the type `custom`. It:

- checks the contract against the schema, and fails the build where it doesn't match
- requires the contract's `domain`, which an OpenAPI or rules document of the set must define
- ships the schema and its contracts in the build and the release, so other code can read them

It does nothing else with them. The mock server doesn't serve them, nothing is generated from them, and nothing checks one contract against another, such as a checklist naming an operation that doesn't exist. Code of your own does that, reading the contracts from the release.

## Extending a registry or a config

Two framework types leave room for a package to shape: a registry's entries, and a config's catalogs. A package can write a schema that extends the framework's schema for one of them, with `allOf`, and its contracts are then that type, which the framework serves and checks as it does any registry or config.

```yaml
# safety-net's workflow-config-schema.yaml
$schema: "https://json-schema.org/draft/2020-12/schema"
title: Workflow Config
allOf:
  - $ref: "https://blueprint.codeforamerica.org/core/schemas/config-schema.yaml"
required: [queues]
properties:
  queues: { ... }      # the queue catalog, with what each queue must have
unevaluatedProperties: false
```

`workflow-config.yaml` names this schema in `$schema`, and is a config: the framework seeds its queues as it does any config's catalogs.

The framework reads the type from what the schema extends, through its `allOf` entries and a top-level `$ref`, followed through schemas that extend others. That's the framework's rule, not JSON Schema's: JSON Schema has no notion of a document's type.

An extending schema can add only what the framework's schema leaves open: catalogs in a config, and fields of a registry's entries. With `allOf`, each schema is checked on its own, so a field the framework's schema refuses stays refused.

Extending any other framework schema, such as a state machine's, fails the build (`extends-unsupported`). The framework reads those types field by field, so for another kind of contract, write a schema of your own instead, which makes its contracts `custom`.

## Changing a type

Once released, a type's schema is public: other teams write contracts against it. A removed field, a changed field type, or a new required field breaks them. A package can put a version in its URL prefix, such as `url: https://example.org/permits/v1/`, and change it when its contracts break people; every file's URL follows. The framework doesn't require it.
