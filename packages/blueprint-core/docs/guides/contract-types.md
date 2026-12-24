---
description: "Declare a kind of contract file of your own, or extend a registry or config."
---

# Contract Types

A contract type is a kind of contract file, such as an OpenAPI document, a state machine, or a registry. The framework defines most of them. A package can also declare a type of its own, or extend one of two framework types, a [registry](../getting-started/glossary.md#registry) or a config, for its own entries. This guide covers both.

## Before declaring a type

Use what exists first, in this order:

1. a standard format (OpenAPI, AsyncAPI, JSON Schema, Arazzo, OpenAPI Overlay)
2. one of the framework's contract types
3. a field of your own, or an annotation, on an existing contract

For example, an API's records belong in OpenAPI, and a list of named entries other contracts cite belongs in a registry. Declare a type when many files share a shape that nothing above covers, and code reads them.

## Declaring your own type

A type is one JSON Schema file among your package's contracts, for example in a `schemas/` folder. Give it a `title`, the name people see, and a `description` that says when to write one.

```yaml
# the tickets package: contracts/schemas/checklist-schema.yaml
$schema: "https://json-schema.org/draft/2020-12/schema"
title: Checklist
description: >
  The items someone works through for one task in a domain, such as the
  steps to try before a ticket is sent on.
type: object
required: [domain, name, items]
properties:
  domain: { type: string }
  name: { type: string }
  items: { type: array, items: { ... } }
```

The schema's URL is your package's `url` from `blueprint.yaml` followed by the file's path, here `https://example.org/tickets/schemas/checklist-schema.yaml`, or the `$id` the schema declares. See [Contract Packages](contract-packages.md#naming-files-by-url).

A contract of the type names that URL in full in `$schema`, and says which domain it belongs to:

```yaml
# a set's contracts: contracts/tickets-printer-checklist.yaml
$schema: https://example.org/tickets/schemas/checklist-schema.yaml
domain: tickets
name: Printer problems
items:
  - id: restart
    label: Turn the printer off and on again
```

The framework gives such a contract the type `custom`. It:

- checks the contract against the schema, and fails the build where it doesn't match
- requires the contract's `domain`, which an OpenAPI, AsyncAPI or rules document of the set must define
- ships the schema and its contracts in the build and the release, so other code can read them

It does nothing else with them. The mock server doesn't serve them, and nothing is generated from them. What the schema can't state, such as a checklist naming an operation that doesn't exist, a validator of your own checks (below).

## Checks across contracts

A JSON Schema checks one file. A check that needs more, such as "each item's id is unique" or "the operation this names exists", is a validator: a command in your package, in any language, that validation runs on the whole contract set. It reads the set as JSON on stdin and writes what it found as JSON on stdout, as a protoc plugin does.

List its command in your package's `blueprint.yaml`, run with your package's folder as its working directory, and the files it runs in `package.json`'s `files`, so they're published:

```yaml
# the tickets package: blueprint.yaml
sources: [contracts]
url: https://example.org/tickets/
validators:
  - command: [node, validators/checklists.mjs]
```

```js
// the tickets package: validators/checklists.mjs
const CHECKLIST = 'https://example.org/tickets/schemas/checklist-schema.yaml';

let text = '';
for await (const chunk of process.stdin) text += chunk;
const { docs } = JSON.parse(text);

const findings = [];
for (const doc of docs.filter((d) => d.content?.$schema === CHECKLIST)) {
  const seen = new Set();
  (doc.content.items ?? []).forEach((item, i) => {
    if (seen.has(item.id)) {
      findings.push({
        rule: 'duplicate-item-id',
        message: `An earlier item's id is ${item.id} too. Give each item an id of its own.`,
        path: `${doc.path}#/items/${i}/id`,
      });
    }
    seen.add(item.id);
  });
}
process.stdout.write(JSON.stringify(findings));
```

The file ends in `.mjs` so Node runs it as a module, which the `for await` at its top level needs; or name it `.js` and add `"type": "module"` to `package.json`. In another language it's the same: read the JSON from stdin, write the findings to stdout, and list the command, such as `[python3, validators/checklists.py]`. Write nothing else to stdout. Anything for people, such as progress or an error, goes to stderr, which shows in the terminal as it's written.

What it's given and returns is defined in JSON Schema, in `https://contracts.codeforamerica.org/core/defs/validators.yaml`:

- **`Input`:** `{ docs, extracts }`, every document in the set, the packages' included, and what core reads out of the whole set.
- **`Document`:** each of `docs`, a `Doc` exactly as core's own code has it, since a `Doc` is plain data: `path`, `relativePath`, `url`, `package` (the npm name of the package it comes from), `repository` (where it is in its package's repository, from the package.json, or null), `type`, `domain`, `api`, `protocols`, `adapter`, `content`, the parsed file, `refs`, every `$ref` in it, and `model`, for a state machine or an OpenAPI document, a summary of its resources, each naming its parent and children by their collection path, such as `/tickets/{ticketId}/comments`.
- **`extracts`:** what `extract` reads out of the whole set, one entry for each of its types: `relationships`, `stateMachines`, `compositions`, `rules`, `slaTypes`, `metrics`, `config`, `registries`, `examples`, `operations` (with `byId`, every operation each id names, the ones the build generates included) and `references` (every `$ref` into another document, with the document it points into and what it points at there). An entry names a document by its `path` rather than carrying it, to look up in `docs`: `apiPath` for the OpenAPI document a state machine, composition or config catalog is about, and `filePath` for a compositions or rules document itself. So a validator in any language has everything a JavaScript one could ask core for, and core's own checks read the same input.
- **`Output`:** a list of findings, empty when there's nothing wrong.
- **`Finding`:**
  - `rule`: in lower case with dashes, such as `duplicate-item-id`
  - `message`: what's wrong and what to do about it
  - `path`: the document's `path`, optionally followed by `#` and a JSON Pointer to the part it's about
  - `severity`: optional, `error` or `warning`; an error when left out

Core's own checks across the set, such as two files with one URL, are a validator of the same kind, a command run the same way. Validation runs every installed package's validators too, with nothing to turn on. It:

- shows each finding with your package's name before its rule, `@example/tickets/duplicate-item-id`, so two packages can each have a rule of one name
- refuses a finding on a contract whose `$schema` isn't one of your package's schemas, so one package can't fail another's contracts
- fails, on your package's `blueprint.yaml`, when a command can't be run, exits with an error (what it wrote to stderr is in the terminal, above the report), or writes something that isn't a list of findings
- finds your validators in your package where it's installed, so a build, which holds only contracts, is checked by the validators of the packages installed where it's validated; a package that isn't installed there fails, by name

Whatever a command runs has to be installed where validation runs, such as `python3`.

## Extending a registry or a config

Two framework types leave room for a package to extend: a registry, a named list of entries other contracts cite, and a config, a file of records every deployment starts with. A config holds catalogs, one for each resource it fills in, and the framework seeds each, adding its records to the resource's collection when they aren't there yet ([Config-managed resources](../conventions/resources.md#config-managed-resources)). A package can write a schema that extends the framework's schema for either, with `allOf`, saying what a registry's entries or a config's catalogs must hold. Its contracts are then that type, which the framework serves and checks as it does any registry or config.

```yaml
# the transcription package: contracts/transcription-transcripts-config-schema.yaml
$schema: "https://json-schema.org/draft/2020-12/schema"
$id: "https://contracts.codeforamerica.org/transcription/transcription-transcripts-config-schema.yaml"
title: Transcription Config
allOf:
  - $ref: "https://contracts.codeforamerica.org/core/schemas/config-schema.yaml"
properties:
  profiles: { ... }    # the profile catalog, with what each profile must have
unevaluatedProperties: false
```

[`transcription-transcripts-config.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/contracts/transcription-transcripts-config.yaml) names this schema in `$schema`, and is a config: the framework seeds its profiles as it does any config's catalogs. The decision-support package's [`suggestion-categories-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/contracts/schemas/suggestion-categories-schema.yaml) extends a registry the same way, requiring a field on each entry.

The framework reads the type from what the schema extends, through its `allOf` entries and a top-level `$ref`, followed through schemas that extend others. That's the framework's rule, not JSON Schema's: JSON Schema has no notion of a document's type.

An extending schema can add only what the framework's schema leaves open: catalogs in a config, and fields of a registry's entries. With `allOf`, each schema is checked on its own, so a field the framework's schema refuses stays refused.

Extending any other framework schema, such as a state machine's, fails the build (`extends-unsupported`). The framework reads those types field by field, so for another kind of contract, write a schema of your own instead, which makes its contracts `custom`.

## Changing a type

Once released, a type's schema is public: other teams write contracts against it. A removed field, a changed field type, or a new required field breaks them. A package can put a version in its URL prefix, such as `url: https://example.org/tickets/v1/`, and change it when its contracts break people; every file's URL follows. The framework doesn't require it.
