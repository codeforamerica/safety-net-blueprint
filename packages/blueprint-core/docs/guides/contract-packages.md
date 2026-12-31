---
description: "Use another team's contracts as an npm package, and publish your own."
---

# Contract Packages

A contract package is an npm package that holds contracts: one or more
domains' OpenAPI documents, state machines, rules and the rest. A contract
set uses one the way code uses a library: it lists the package as a
dependency, npm installs it at the version the lock file pins, and the build
reads the package's contracts alongside the set's own. Nobody copies another
team's files into their repository, and upgrading a package is a deliberate
version change. The blueprint repository's test harness uses one: its
document management is a package, in
[`packages/blueprint-harness/packages/document-management/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-harness/packages/document-management).

A domain is a bounded context in Domain-Driven Design's sense: a part of a
system with its own model and its own words, such as tickets or document
management. A contract declares its domain with `info.x-domain` in OpenAPI,
AsyncAPI and Arazzo documents, and `domain` in other files.

## Use a package

1. Install it, as in any npm project. `package-lock.json` pins its version:

   ```bash
   npm install @example/documents
   # A set's devDependencies count as well as its dependencies; a package's
   # devDependencies don't, since npm never installs them where it's used.
   # So a set that's itself published lists a tool only it uses, such as the
   # Explorer, as a devDependency, and nobody who uses the set gets that tool.
   ```

1. In the set's `blueprint.yaml` ([Settings](contract-sets.md#settings)), say
   where its own contracts are:

   ```yaml
   sources: [contracts]   # sources: [] for a set with no contracts of its own,
                          # only the packages it uses and its settings for them
   ```

1. Build your project:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build   # add --overlay=./overlays once you have overlays
   ```

See [Build and Release](../concepts/build-and-release.md#1-the-framework-and-contract-packages)
for how the build finds packages and what it writes. The
[Explorer](../../../blueprint-explorer/docs/concepts/explorer.md) is the site
that shows a set's contracts and docs.

### Teams that don't use Node

Writing a package doesn't need JavaScript
([Before you start](../getting-started/new-domain-builders.md#before-you-start)).
Building a set needs Node and npm, which find, pin and install its packages.
Using the result doesn't: a release is plain YAML, with
`.blueprint/manifest.yaml` naming each package and its URL prefix, so a team
writing its service in another language reads the release and implements
against it. If that team can't install from npm, publish the release where
it can get it, such as a GitHub release.

### Change a package's contracts

Change what a package declares with an overlay, never by editing the
installed files
([Naming what an overlay changes](overlay-guide.md#naming-what-an-overlay-changes)):

```yaml
overlay: 1.0.0
info:
  title: Our document types
  version: 1.0.0
x-domain: document-management   # keeps working however the package lays out its files
actions:
  - target: $.components.schemas.DocumentWritable.properties.documentTypeId
    update:
      description: One of our document types.
```

When an overlay narrows a field the package's examples use, such as the
subject types a transcript may have, change those examples in the same
overlay ([An Example No Longer Matches](overlay-guide.md#an-example-no-longer-matches)).

### Add to a package's lists

A registry is a domain's list of named entries, such as the transcription
services a transcription package offers. Add entries with a registry file of
your own; the two files' entries combine into one list. The harness adds a
fake service to the
[transcription package's](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/transcription/contracts)
`transcription-services` this way
([its file](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/contracts/domains/transcription/transcription-transcripts-registry-transcription-services.yaml)):

```yaml
# contracts/transcription-transcripts-registry-transcription-services.yaml
$schema: https://contracts.codeforamerica.org/core/schemas/registry-schema.yaml
domain: transcription            # the package's domain
type: transcription-services     # and the registry's type
entries:
  fake-secured:                  # an id the package's registry doesn't use
    description: A fake service behind sign-in, standing in for one an organization hosts.
```

### Settings

A set's [settings](contract-sets.md#settings) apply to the packages it uses
too. A package can also take settings of its own, which the set gives under
`packages`, as `pyproject.toml` holds each tool's under `[tool.NAME]`:

```yaml
# the set's blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':   # the package's npm name
    brand:
      name: Permits
    menu:
      - autogenerate: domains
```

Validation checks each section against the schema in the package's
`blueprint.yaml` ([Taking settings](#taking-settings)), or `{}` when the set
gives none, so a schema that requires something fails a set that leaves it
out:

| Finding | Cause |
|---|---|
| `package-settings-invalid` | A section doesn't match its package's schema |
| `unknown-package-settings` | A section for a package the set doesn't use |
| `package-takes-no-settings` | A section for a package that has no `settingsSchema` |
| `settings-schema-invalid` | A package's `settingsSchema` isn't a JSON Schema, or has a `$ref` that names nothing |

## Writing a package

1. Scaffold the project, which writes `blueprint.yaml`, `package.json`, and
   `contracts/` and `docs/` folders:

   ```bash
   npx -p @codeforamerica/blueprint-cli blueprint-scaffold project --name @example/documents --url https://example.org/documents/ --out documents
   ```

1. Fill in its `blueprint.yaml`:

   ```yaml
   # blueprint.yaml, beside package.json
   $schema: https://contracts.codeforamerica.org/core/schemas/blueprint-schema.yaml

   # The folders holding its contracts; sources: [] for a package that only
   # adds validators or generators. Put the overlays its contracts need, such
   # as roles they add to the framework's RoleType, here too: the build
   # applies them wherever it's used, before the set's own
   # (../concepts/build-and-release.md#2-apply-overlays).
   sources: [contracts]

   # The URL prefix its files are known by; see Naming files by URL. Required
   # for a package other sets use, unless it has no contracts.
   url: https://example.org/documents/

   # Optional: a JSON Schema of the settings a set can give it; see Taking settings
   # settingsSchema: ...

   # Optional: commands, in any language, that check contracts of its own types
   # in ways their schemas can't, such as one contract against another
   # (contract-types.md#checks-across-contracts)
   # validators:
   #   - command: [node, validators/forms.js]

   # Optional: commands that add files to the build of every set that uses it,
   # such as tool definitions generated from its contracts; see Adding to the build
   # generators:
   #   - command: [node, generators/tools.js]
   #     phase: build:validate

   # No settings, such as events or outputs: leave those to the sets that use it
   ```

   And its `package.json`:

   ```json
   {
     "name": "@example/documents",
     "version": "0.1.0",
     "files": ["blueprint.yaml", "contracts/", "docs/"],
     "peerDependencies": {
       "@codeforamerica/blueprint-core": ">=0.5.0"
     }
   }
   ```

   `files` must list the `blueprint.yaml`, each source and every file a
   validator or generator runs, so npm publishes them; validation fails
   (`unpublished-file`) when it leaves one out. `peerDependencies` names the
   versions of blueprint-core, and of any other package it uses, that the
   package works with ([Depending on other packages](#depending-on-other-packages)).

1. Build it, as any set:

   ```bash
   npx blueprint-build --spec=./blueprint.yaml --out=./build
   ```

A package can also offer demos, apps the Explorer's playground runs to show
what its contracts do, under its `./demos` export
([Demos](../../../blueprint-explorer/docs/guides/explorer-portal.md#demos-the-demos-export)).

### Share a package

The simplest way needs no package registry:

```bash
# From GitHub: tag a version and push it
git tag v0.1.0
git push --tags
npm install github:example/documents#v0.1.0   # in the project that uses it

# From npm, when you're ready for a package registry
npm login                                     # once
npm publish
npm install @example/documents                # in the project that uses it
```

For packages only your organization should see, point your scope at
[GitHub Packages](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry)
in `.npmrc` and `npm publish`; others install it the same way, with a GitHub
token. To publish without anyone running npm by hand, have an automated
build (CI), such as a GitHub Action, run `npm publish` when you push a tag.

### Naming files by URL

Each file in a package is known by its URL: the package's `url` followed by
the file's path within its source folder. Another package, or a set, refers
to it by that URL:

```yaml
documentId:
  # contracts/schemas/document.yaml in the package above
  $ref: https://example.org/documents/schemas/document.yaml#/DocumentId
```

The URL is a name, as JSON Schema's `$id` is: nothing is fetched from it, and
the file is read from wherever npm installed the package, so a `$ref` works
however it's installed and whichever version is pinned. It doesn't need to
be a live site, but use a domain your organization controls, end the prefix
with `/`, and pick one no other package uses, not inside another package's.
A file that declares its own `$id` must use its URL. A package refers to the
framework's shared schemas, such as pagination and error responses, the same
way, under `https://contracts.codeforamerica.org/core/`. See
[Build and Release](../concepts/build-and-release.md#1-the-framework-and-contract-packages)
for what the build and validation check.

### Adding to the build

A generator is a command in your package, in any language, that adds files
to the build of every set that uses the package, as a protoc plugin adds
files to a Protocol Buffers build. It runs in the package's folder, reads
JSON on stdin and writes the files it adds as JSON on stdout, as
`https://contracts.codeforamerica.org/core/defs/generators.yaml` defines.

1. List it in the package's `blueprint.yaml`, and its file in `package.json`'s
   `files`:

   ```yaml
   generators:
     - command: [node, generators/tools.js]
       phase: build:validate
       # When it runs, after the step of the build or release it's named for:
       # build:load      once every contract is in one set, before any overlay
       # build:overlay   right after overlays, before core's steps, such as adding endpoints
       #                 and filling in enum values: to add contracts based on the set as
       #                 overlays change it, which core's steps then finish
       # build:core      after core's steps, the last of which compiles each ruleset's graph,
       #                 before validation
       # build:validate  once the set passes validation; not run on a set with errors, so
       #                 nothing is made from contracts known to be wrong
       # release         once an environment's release is made and passes validation, with its
       #                 addresses and sign-in; blueprint-release writes the files in that release
   ```

1. Write the command:

   ```js
   // generators/tools.js
   import { readFileSync } from 'node:fs';

   // stdin: the contract set, as a validator reads it, and the set's settings
   // for this package, {} when it gives none
   const { docs, settings } = JSON.parse(readFileSync(0, 'utf8'));
   const prefix = settings.prefix ?? 'tool_';
   const domains = [...new Set(docs.map((doc) => doc.domain).filter(Boolean))];

   // Anything for people goes to stderr, shown in the terminal as it's written
   console.error(`Writing tools for ${domains.length} domains`);

   const files = domains.map((domain) => ({
     path: `tools/${domain}.json`,   // relative to the package's folder; no leading /, no .., no two alike
     content: JSON.stringify({ name: `${prefix}${domain}` }),
     // for a binary file, such as an image: its bytes in base64 and encoding: 'base64', which the build decodes
   }));

   // stdout: the files, and nothing else. Never write them yourself: the build
   // checks every path before it writes anything
   process.stdout.write(JSON.stringify(files));
   ```

1. Build a set that uses the package.

What happens to the files depends on the phase:

- **In `build:load`, `build:overlay` and `build:core`, files join the set**,
  under `generated/PACKAGE-NAME/`. Each `.yaml` file is a contract, and the
  steps after the phase apply to it, validation included. It has your
  package's URL prefix followed by its path, as your own files do, or the
  `$id` it declares; a URL another file already has fails the build. Any
  other file is only written.
- **In `build:validate` and `release`, files are for people and tools,** such
  as a site or clients, under `dist/PACKAGE-NAME/`, and never contracts,
  since nothing checks them. The build's manifest names `dist`, so nothing
  reads it as contracts and a release doesn't carry the build's. To make
  contracts, use a phase before validation.
- **To change a document already in the set, return an overlay,** never a
  new copy. One from `build:load` is applied with your package's own
  overlays; one from a later phase right away. It can change any contract,
  ones generators added included, but not another overlay. Its `replace` or
  `add` can `$ref` a file your generator also returns, relative to the
  overlay.
- **A set can choose other folders** with `outputs.generators` and
  `outputs.dist` in its `blueprint.yaml`, and must if any of its own files
  would be in one; the build says so. A bad path, or two files at one path,
  fails the build, naming the package and the command.
- **A set that doesn't want one of your generators** can replace it with its
  own ([Changing a package's blueprint.yaml](overlay-guide.md#changing-a-packages-blueprintyaml)).
  A generator in another language needs that language wherever the build
  runs, on developer machines and in CI, never where the application runs;
  say so in your README.

### Adding code samples in a language

To show how each operation is called in a language, add a `build:core`
generator that returns, for each OpenAPI document, an overlay adding a
sample to each operation's `x-codeSamples`, the OpenAPI extension for code
samples. The Explorer's own generators do this for curl and TypeScript
([`packages/blueprint-explorer/generators/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-explorer/generators)),
and its API reference shows every sample, with Try it, its form for sending
a request, filling them in.

```yaml
# what the generator returns, for tickets-openapi.yaml
overlay: 1.0.0
info: { title: Python samples, version: 1.0.0 }
extends: https://example.org/tickets/tickets-openapi.yaml
actions:
  - target: $.paths['/tickets/{ticketId}/resolve'].post
    update:                 # adds to the list, beside other packages' samples
      x-codeSamples:
        - lang: Python      # the language, such as Python or curl
          # label: Async    # only to tell apart two samples in one language; keep it short
          source: |
            # Marks the ticket resolved
            response = client.resolve_ticket(ticket_id="{{$request.path.ticketId}}")
```

- **Write each value a caller fills in as an OpenAPI runtime expression in
  double braces:** `{{$request.path.NAME}}`, `{{$request.query.NAME}}`,
  `{{$request.header.NAME}}` and `{{$request.body}}`. Write every parameter,
  optional ones too, each optional one on a line of its own: Try it leaves
  out the line of one its form leaves empty.
- **Place each value where a plain value works,** such as inside a string's
  quotes. Try it escapes a value for where it goes in curl and TypeScript
  only; in another language it puts the value in as it is.
- **Leave out credentials.** How callers sign in differs by environment, and
  the Explorer adds the chosen one's headers when it shows a sample.
- **Write the address as the document's server,** such as `${TICKETS_URL}`,
  which each release fills in.
- **Put anything longer than a label in a comment** at the top of `source`.

Samples are in the order generators run: each package's after those of the
packages it uses, and the set's own last
([Packages' generators](../concepts/build-and-release.md#packages-generators)).
The API reference has a tab for each language and, for one with more than
one sample, a second row naming each by its label, or by the language and
its place, such as `curl 2`.

### Taking settings

A package a set should be able to configure writes a JSON Schema of its
settings in its `blueprint.yaml`, as a VS Code extension declares its
settings in its manifest:

```yaml
# blueprint.yaml
sources: [contracts]
url: https://example.org/tools/
settingsSchema:
  type: object
  additionalProperties: false
  properties:
    prefix:
      type: string
      default: tool_
      description: What each tool's name starts with.
  # A $ref to another file resolves against the package's url, so
  # schemas/shared.yaml is that file among its contracts; its own definitions
  # are reached from the top of the file, as #/settingsSchema/$defs/NAME
```

A set gives its values under `packages` ([Settings](#settings)), validation
checks them against the schema, and each of the package's generators gets
them as `settings`. Files a setting names are relative to the set's
`blueprint.yaml`. The Explorer works this way: see its
[`blueprint.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/blueprint.yaml).

### A kind of contract of your own

A package can declare a type of contract the framework doesn't have, or
shape its own kind of registry or config. See
[Contract Types](contract-types.md).

### Depending on other packages

A package that uses another lists it in `peerDependencies`, not
`dependencies`, so the set installs one copy that every package shares, as
TypeSpec (Microsoft's language for describing APIs) requires of its
libraries. See the `peerDependencies` of the harness's intake package, in
[`packages/blueprint-harness/packages/intake/package.json`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/packages/intake/package.json).

### One domain in several packages

A team can publish one domain as several packages. Their definitions
combine, so don't define the same route, resource name, event type, or
operation id in two of them.

### A domain's design docs

Put a domain's own doc at the top of the package's `docs/` folder, named for
the domain and the kind, such as `docs/document-management-architecture.md`,
and list `docs/` in `files` so it ships with the package. The Explorer lists
the doc under Domains and opens it from the domain's Docs tab. See
[Package docs](../conventions/contract-files.md#package-docs) for where other
docs go.

## Sharing schemas between domains

Two domains in separate packages sometimes need the same schema, such as a
customer that orders and billing both describe. Domain-Driven Design's
context mapping names two ways to share it:

- **A shared kernel: a third package both depend on.** Put the shared
  schemas in their own package, list it in each domain's `peerDependencies`,
  and refer to its schemas by URL. Keep it small: every change to it needs
  both teams. The framework's shared schemas work this way for every
  package.
- **Customer and supplier: one domain owns the schema.** When billing only
  reads the orders domain's customer, orders publishes it, and billing lists
  the orders package in `peerDependencies` and refers to its schema by URL.

Before sharing, check whether the schema really belongs to one domain. Many
"common" schemas are one domain's, which the others refer to by id. And when
a word means different things in two domains, each gets a schema of its own:
sharing one would tie together two models that should change separately.

## References

- Domain-Driven Design's bounded contexts and context mapping (shared kernel,
  customer and supplier): how domains and shared schemas are divided
- [protoc plugins](https://protobuf.dev/reference/other/): the model for
  generators
- [`pyproject.toml`'s `[tool]` table](https://packaging.python.org/en/latest/guides/writing-pyproject-toml/)
  and VS Code's
  [contributed settings](https://code.visualstudio.com/api/references/contribution-points#contributes.configuration):
  the model for package settings
