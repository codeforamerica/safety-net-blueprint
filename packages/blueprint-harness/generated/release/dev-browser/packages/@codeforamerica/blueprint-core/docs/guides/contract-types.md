---
description: "Declare a kind of contract file of your own, or extend a registry or config."
---

# Contract Types

A contract type is a kind of contract file with a JSON Schema of its own, as
an OpenAPI document, a state machine and a
[registry](../getting-started/glossary.md#registry) are. The framework
defines most; a package can declare one of its own, such as a checklist of steps to try before a ticket is sent on. Unlike a
JSON Schema you run yourself, the build finds every contract of the type,
checks it, and ships it in the build and the release for your code to read.

## Choose what to use

Use what exists first, in this order:

1. a standard format (OpenAPI, AsyncAPI, JSON Schema, Arazzo, OpenAPI Overlay)
1. one of the framework's contract types
1. a field of your own, or an annotation, on an existing contract

An API's records belong in OpenAPI, and a list of named entries other
contracts cite belongs in a registry. Declare a type when many files share a
shape that nothing above covers, and code reads them.

## Declare a type

1. Among your package's contracts, write a JSON Schema:

   ```yaml
   # the tickets package: contracts/schemas/checklist-schema.yaml
   # Its URL is the package's url from blueprint.yaml followed by the file's path,
   # https://example.org/tickets/schemas/checklist-schema.yaml, or the $id it declares.
   $schema: "https://json-schema.org/draft/2020-12/schema"
   title: Checklist        # the name people see
   description: >          # when to write one
     The items someone works through for one task in a domain, such as the
     steps to try before a ticket is sent on.
   type: object
   required: [domain, name, items]
   properties:
     domain: { type: string }
     name: { type: string }
     items:
       type: array
       items:
         type: object
         required: [id, label]
         properties:
           id: { type: string }
           label: { type: string }
   ```

   See [Naming files by URL](contract-packages.md#naming-files-by-url).

1. Write contracts of the type, in the package or in a set that uses it:

   ```yaml
   # contracts/tickets-printer-checklist.yaml
   $schema: https://example.org/tickets/schemas/checklist-schema.yaml   # the schema's URL, in full
   domain: tickets   # required; an OpenAPI, AsyncAPI or rules document of the set must define it
   name: Printer problems
   items:
     - id: restart
       label: Turn the printer off and on again
   ```

1. Build:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   ```

The contract's type is `custom`. The build fails where it doesn't match the
schema, and ships the schema and its contracts in the build and the release.
It does nothing else with them: the mock server doesn't serve them, and
nothing is generated from them. For what the schema can't state, add a
validator.

## Checks across contracts

A JSON Schema checks one file. A check that needs more, such as "each item's
id is unique" or "the operation this names exists", is a validator: a command
in your package, in any language, that validation runs on the whole contract
set. It reads the set as JSON on stdin and writes its findings as JSON on
stdout, as a protoc plugin does.

1. Write the validator:

   ```js
   // the tickets package: validators/checklists.mjs
   // .mjs so Node runs it as a module, which the top-level for await needs;
   // or name it .js and add "type": "module" to package.json.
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
   // Write nothing else to stdout. Anything for people, such as progress or an
   // error, goes to stderr, which shows in the terminal as it's written.
   process.stdout.write(JSON.stringify(findings));
   ```

1. List its command in your package's `blueprint.yaml`, and the files it runs
   in `package.json`'s `files`, so they're published:

   ```yaml
   # the tickets package: blueprint.yaml
   sources: [contracts]
   url: https://example.org/tickets/
   validators:
     - command: [node, validators/checklists.mjs]   # or [python3, validators/checklists.py];
                                                     # runs in your package's folder
   ```

1. Build:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   ```

Whatever a command runs, such as `python3`, has to be installed where
validation runs.

### Input and output

What a validator is given and returns is defined in JSON Schema, in
`https://contracts.codeforamerica.org/core/defs/validators.yaml`:

```yaml
Input:                # { docs, extracts }
  docs:               # every document in the set, the packages' included: each a Document,
                      # a Doc exactly as core's own code has it, since a Doc is plain data
    - path:           # a Finding names the document by this
      relativePath:
      url:
      package:        # the npm name of the package it comes from
      repository:     # where it is in its package's repository, from package.json, or null
      type:
      domain:
      api:
      protocols:
      adapter:
      content:        # the parsed file
      refs:           # every $ref in it
      model:          # for a state machine or an OpenAPI document, a summary of its resources,
                      # each naming its parent and children by collection path,
                      # such as /tickets/{ticketId}/comments
  extracts:           # what extract reads out of the whole set, one entry for each of its types:
                      # relationships, stateMachines, compositions, rules, slaTypes, metrics,
                      # config, registries, examples, operations (with byId, every operation
                      # each id names, the generated ones included) and references (every $ref
                      # into another document, with the document it points into and what it
                      # points at there). An entry names a document by its path, to look up in
                      # docs: apiPath for the OpenAPI document a state machine, composition or
                      # config catalog is about, filePath for a compositions or rules document.
Output:               # a list of findings, empty when there's nothing wrong
  - rule: duplicate-item-id          # lower case with dashes
    message: An earlier item's ...   # what's wrong and what to do about it
    path: ${doc.path}#/items/1/id    # the document's path, optionally followed by #
                                     # and a JSON Pointer to the part it's about
    severity: error                  # optional: error or warning; error when left out
```

So a validator in any language has everything a JavaScript one could ask core
for, and core's own checks read the same input; [Doc](javascript-api.md#doc)
says what each document's fields hold. Core's own checks across the
set, such as two files with one URL, are a validator of the same kind, run the
same way. Validation runs every installed package's validators, with nothing
to turn on, and:

```text
  ✗ /home/you/tickets/contracts/tickets-printer-checklist.yaml
      error   @example/tickets/duplicate-item-id (at /items/1/id): An earlier item's id is restart too. ...
```

- It shows each finding with your package's name before its rule, so two
  packages can each have a rule of one name.
- It refuses a finding on a contract whose `$schema` isn't one of your
  package's schemas, so one package can't fail another's contracts.
- It fails, on your package's `blueprint.yaml`, when a command can't be run,
  exits with an error (what it wrote to stderr is in the terminal, above the
  report), or writes something that isn't a list of findings; and when a file
  the command runs is missing from `package.json`'s `files`.
- It finds your validators in your package where it's installed, so a build,
  which holds only contracts, is checked by the validators of the packages
  installed where it's validated; a package that isn't installed there fails,
  by name.

## Extend a registry or a config

A package can extend two framework types: a registry, a named list of entries
other contracts cite, and a config, a file of records every deployment starts
with. Extend one instead of declaring a type when your files are that kind of
list, so the framework serves and checks them as it does any registry or
config.

1. Write a schema that extends the framework's with `allOf`:

   ```yaml
   # the tickets package: contracts/schemas/printers-schema.yaml
   $schema: "https://json-schema.org/draft/2020-12/schema"
   title: Printers
   description: The printers a ticket can be about. Each entry says which floor it's on.
   allOf:
     - $ref: "https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml"
       # or config-schema.yaml. Extending any other framework schema, such as a state
       # machine's, fails the build (extends-unsupported): the framework reads those types
       # field by field. Write a schema of your own instead, which makes its contracts custom.
   properties:
     entries:
       additionalProperties:   # what each entry must hold; with allOf, each schema is
         required: [floor]     # checked on its own, so a field the framework's refuses stays refused
         properties:
           floor: { type: integer }
   ```

1. Name it in a contract's `$schema`:

   ```yaml
   # contracts/tickets-registry-printers.yaml
   $schema: https://example.org/tickets/schemas/printers-schema.yaml   # makes this a registry
   domain: tickets
   type: printers
   entries:
     lobby_printer:          # an entry's id, in snake_case
       description: The printer by the front desk.
       floor: 1
   ```

1. Build:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   ```

The framework reads the type from what the schema extends, through its `allOf`
entries and a top-level `$ref`, followed through schemas that extend others.
That's the framework's rule: JSON Schema has no notion of a document's type.
An extending schema can add only what the framework's leaves open: fields of a
registry's entries, and catalogs in a config, one for each resource it fills
in, whose records the framework adds to the resource's collection when they
aren't there yet ([Config-managed resources](../conventions/resources.md#config-managed-resources)).

For examples, see the transcription package's
[`transcription-transcripts-config-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/contracts/transcription-transcripts-config-schema.yaml),
which
[`transcription-transcripts-config.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/contracts/transcription-transcripts-config.yaml)
names in `$schema`, so the framework seeds its profiles as it does any
config's catalogs; and the decision-support package's
[`suggestion-categories-schema.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/decision-support/contracts/schemas/suggestion-categories-schema.yaml),
which requires a field on each registry entry.

## Change a type

Once released, a type's schema is public: other teams write contracts against
it. A removed field, a changed field type, or a new required field breaks
them. To say so, a package can put a version in its URL prefix, such as
`url: https://example.org/tickets/v1/`, and change it when its contracts break
people; every file's URL follows. The framework doesn't require it.
