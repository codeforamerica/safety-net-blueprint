---
description: "Use another team's contracts as an npm package, and publish your own."
---

# Contract Packages

A contract package is an npm package that holds contracts: one or more domains' OpenAPI documents, state machines, rules and the rest. A contract set uses a package the way code uses a library: it lists the package as a dependency, npm installs it at the version the lock file pins, and the build reads the package's contracts alongside the set's own. Nobody copies another team's files into their repository, and upgrading a package is a deliberate version change.

A domain is a bounded context in Domain-Driven Design's sense: a part of a system with its own model and its own words, such as tickets or document management. A contract set declares a domain with `info.x-domain` on its OpenAPI, AsyncAPI and Arazzo documents, and `domain` on its other files.

The blueprint repository's test harness uses one: its document management is a package, in [`packages/blueprint-harness/packages/document-management/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-harness/packages/document-management).

## Using packages in a contract set

A contract set that uses packages has two files at its root, beside its contracts:

- **`package.json`** lists the packages it uses, as any npm project does. npm installs them, and `package-lock.json` pins their versions. A set's `devDependencies` count as well as its `dependencies`. A package's `devDependencies` don't, since npm never installs them where the package is used. So a set that's itself published, such as a domain's own contracts, lists a tool it alone uses, such as the [Explorer](../../../blueprint-explorer/docs/concepts/explorer.md), the site that shows a set's contracts and docs, in its `devDependencies`, and nobody who uses it gets that tool.
- **`blueprint.yaml`** says where the set's own contracts are, its [`sources`](contract-sets.md#settings), and holds its [settings](contract-sets.md#settings). A set with no contracts of its own, only the packages it uses and its settings for them, lists none: `sources: []`.

Build from the `blueprint.yaml`:

```bash
npx blueprint-build --spec=./blueprint.yaml --out=./build
```

Once you have [overlays](overlay-guide.md), add `--overlay=./overlays`.

See [Build and Release](../concepts/build-and-release.md#1-the-framework-and-contract-packages) for how the build finds the packages and what it writes.

### Teams that don't use Node

Writing a package doesn't need JavaScript; see [Before you start](../getting-started/new-domain-builders.md#before-you-start). Building a set needs Node and npm, which find, pin and install its packages. Using the result doesn't. A release is plain YAML, with `.blueprint/manifest.yaml` naming each package and its URL prefix, so a team writing its service in another language reads the release and implements against it. Publish the release where that team can get it, such as a GitHub release, if it can't install from npm.

### Changing a package's contracts

Change what a package declares with an overlay, never by editing the installed files. An overlay names the domain it changes with `x-domain`, so it keeps working however the package lays out its files:

```yaml
overlay: 1.0.0
info:
  title: Our document types
  version: 1.0.0
x-domain: document-management
actions:
  - target: $.components.schemas.DocumentWritable.properties.documentTypeId
    update:
      description: One of our document types.
```

See [Naming what an overlay changes](overlay-guide.md#naming-what-an-overlay-changes).

When an overlay narrows a field the package's examples use, such as the subject types a transcript may have, change those examples in the same overlay, so they use values your set accepts. See [An Example No Longer Matches](overlay-guide.md#an-example-no-longer-matches).

### Adding to a package's lists

A registry is a domain's list of named entries, such as the transcription services a transcription package offers. A set adds entries to a package's registry with a registry file of its own that declares the package's domain and the registry's type. The two files' entries combine into one list, so give each entry an id the package's registry doesn't use. For example, the blueprint repository's test harness adds a fake service to the transcription package's `transcription-services` registry ([`packages/transcription/contracts/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/transcription/contracts)) this way.

### Settings

A set's settings apply to the packages it uses too. See [Settings](contract-sets.md#settings).

A package can also take settings of its own, which the set gives under `packages` in its `blueprint.yaml`, each section under the package's npm name, as `pyproject.toml` holds each tool's under `[tool.NAME]`:

```yaml
# the set's blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    brand:
      name: Permits
    menu:
      - autogenerate: domains
```

Validation checks each section against the schema in the package's `blueprint.yaml` (see [Taking settings](#taking-settings)), or `{}` when the set gives none, so a schema that requires something fails a set that leaves it out. It reports:

- `package-settings-invalid`: a section that doesn't match its package's schema.
- `unknown-package-settings`: a section for a package the set doesn't use.
- `package-takes-no-settings`: a section for a package that has no `settingsSchema`.
- `settings-schema-invalid`: a package whose `settingsSchema` isn't a JSON Schema, or has a `$ref` that names nothing.

## Writing a package

A package is an npm package with a `blueprint.yaml` at its root, beside its `package.json`. Start one with:

```bash
npx -p @codeforamerica/blueprint-cli blueprint-scaffold project --name @example/documents --url https://example.org/documents/ --out documents
```

which writes both files, and `contracts/` and `docs/` folders:

```yaml
# blueprint.yaml
$schema: https://contracts.codeforamerica.org/core/schemas/blueprint-schema.yaml

# Where the project's contracts are.
sources: [contracts]

# The URL prefix its files are known by: another project's $ref names one
# by this prefix plus its path under contracts/.
url: https://example.org/documents/
```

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

- **`sources`** lists the folders that hold the package's contracts. List them, and the `blueprint.yaml`, in `package.json`'s `files`, so npm publishes them. Validation fails (`unpublished-file`) when `files` leaves out the `blueprint.yaml`, a source, or a file a validator runs. A package with no contracts, one that only adds validators or generators, lists none: `sources: []`.
- **`url`** is the URL prefix the package's files are known by. It's required for a package other sets use, unless it has no contracts.
- **`settingsSchema`**, optional, is a JSON Schema of the settings a set can give the package, written in the `blueprint.yaml`. See [Taking settings](#taking-settings).
- **`validators`**, optional, lists commands, in any language, that check contracts of the package's own types in ways their schemas can't, such as one contract against another. List the files they run in `files` too. See [Checks across contracts](contract-types.md#checks-across-contracts).
- **`generators`**, optional, lists commands, in any language, that add files to the build of every set that uses the package, such as tool definitions generated from its contracts. List the files they run in `files` too. See [Adding to the build](#adding-to-the-build).
- **`peerDependencies`** in `package.json` names the versions of `@codeforamerica/blueprint-core`, and of any other package it uses, that the package works with. See [Depending on other packages](#depending-on-other-packages).
- **No settings.** Leave settings to the sets that use the package.
- **Overlays it needs.** Put the overlays the package's contracts need, such as roles they add to the framework's `RoleType`, in its sources. The build applies them wherever the package is used, before the set's own. See [Apply Overlays](../concepts/build-and-release.md#2-apply-overlays) for the order.

The `url` is an identifier, not an address, so it doesn't need to be a live site, but use a domain your organization controls.

A package can also offer demos, apps the Explorer's playground runs to show what its contracts do, under its `./demos` export: see [Demos](../../../blueprint-explorer/docs/guides/explorer-portal.md#demos-the-demos-export).

### Sharing a package

The simplest way needs no package registry: push the project to GitHub and tag a version, and another project installs it from there. When you're ready for a package registry, publish to npm's.

- **From GitHub:** run `git tag v0.1.0`, then `git push --tags`. Another project runs `npm install github:example/documents#v0.1.0`.
- **npm:** run `npm login` once, then `npm publish`. Another project runs `npm install @example/documents`.
- **GitHub Packages,** for packages only your organization should see: point your scope at [GitHub's registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) in `.npmrc`, then `npm publish`. Another project installs it the same way, with a GitHub token.

To publish without anyone running npm by hand, have an automated build (CI), such as a GitHub Action, run `npm publish` when you push a tag.

### Naming files by URL

Each file in a package is known by a URL: the package's `url` followed by the file's path within its source folder. With the package above, `contracts/schemas/document.yaml` is `https://example.org/documents/schemas/document.yaml`. Another package, or a set, refers to it by that URL:

```yaml
documentId:
  $ref: https://example.org/documents/schemas/document.yaml#/DocumentId
```

The URL is a name, as JSON Schema's `$id` is: nothing is fetched from it, and the file is read from wherever npm installed the package. So a `$ref` works however the package is installed, and whichever version is pinned. Use a domain you control, and end the prefix with `/`.

A file that declares its own `$id` must use its URL. Pick a prefix no other package uses, and not one inside another package's. See [Build and Release](../concepts/build-and-release.md#1-the-framework-and-contract-packages) for what the build and validation check.

A package refers to the framework's shared schemas, such as pagination and error responses, the same way, by their URLs under `https://contracts.codeforamerica.org/core/`.

### Adding to the build

A generator is a command in your package, in any language, that adds files to the build of every set that uses the package, as a protoc plugin adds files to a Protocol Buffers build. It reads JSON on stdin: the contract set, as a validator reads it, and the set's settings for your package as `settings`, `{}` when it gives none. It writes the files it adds as JSON on stdout, and nothing else there, as `https://contracts.codeforamerica.org/core/defs/generators.yaml` defines. Anything for people, such as progress, goes to stderr, which shows in the terminal as it's written:

```yaml
# blueprint.yaml
generators:
  - command: [node, generators/tools.js]
    phase: build:validate
```

```json
[{ "path": "tools/tickets.json", "content": "{ … }" }]
```

- **`phase`** says when it runs, named after the step of the build or release it follows:
  - `build:load`: once every contract is in one set, before any overlay.
  - `build:overlay`: right after overlays, before core's steps, such as adding endpoints and filling in enum values. Use it to add contracts based on the set as overlays change it; core's steps then finish them.
  - `build:core`: after core's steps, the last of which compiles each ruleset's graph, before validation.
  - `build:validate`: once the set passes validation. The build doesn't run these on a set with validation errors, so nothing is made from contracts known to be wrong.
  - `release`: once an environment's release is made and passes validation, with the environment's addresses and sign-in. `blueprint-release` writes the files in that release.
- **In `build:load`, `build:overlay` and `build:core`, what a generator returns joins the set.** Each `.yaml` file is a contract, and the steps after the phase apply to it, validation included. It has your package's URL prefix followed by its path, as your own files do, or the `$id` it declares; a URL another file already has fails the build. Any other file is only written.
- **In `build:validate` and `release`, every file is for people and tools,** such as a site or clients, and never a contract, since nothing checks it. To make contracts, use a phase before validation.
- **A set that doesn't want one of your generators** can replace it with its own, with an overlay on your `blueprint.yaml`; see [Changing a package's blueprint.yaml](overlay-guide.md#changing-a-packages-blueprintyaml). A generator in another language needs that language wherever the build runs, on developer machines and in CI, never where the application runs; say so in your README.
- **To change a document already in the set, return an overlay,** never a new copy of the document. An overlay from `build:load` is applied with your package's own overlays; one from a later phase right away. It can change any contract in the set, including ones generators added, but not another overlay. Its `replace` or `add` can `$ref` a file your generator also returns, relative to the overlay, as your package's own overlays name a file beside them.
- **Each package's files go in its own folder:** `generated/PACKAGE-NAME/` in the phases whose contracts join the set, and `dist/PACKAGE-NAME/` in `build:validate` and `release`. The build's manifest names `dist`, so nothing reads it as contracts and a release doesn't carry the build's. A set can choose other folders with the settings `outputs.generators` and `outputs.dist` in its `blueprint.yaml`; it must, if any of its own files would be in one, and the build says so. A `path` can't start with `/` or climb out with `..`, and one package can't return two files at one path; any of these fails the build, naming the package and the command.
- **A generator returns its files; it never writes them.** The build checks every path before writing anything. A program can write to disk on its own, and nothing can stop it, so don't: a file written that way skips those checks.
- **A file is text,** or, for a binary file such as an image, its bytes in base64 with `"encoding": "base64"`, which the build decodes before writing it.

### Adding code samples in a language

To show how each operation is called in a language, add a `build:core` generator that returns, for each OpenAPI document, an overlay adding one sample to each operation's `x-codeSamples`, the OpenAPI extension for code samples. `update:` adds to the list, so your sample goes beside the others. The Explorer's own generators do this for curl and TypeScript ([`packages/blueprint-explorer/generators/`](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-explorer/generators)), and its API reference shows every sample, with Try it filling them in.

```yaml
# what the generator returns, for tickets-openapi.yaml
overlay: 1.0.0
info: { title: Python samples, version: 1.0.0 }
extends: https://example.org/tickets/tickets-openapi.yaml
actions:
  - target: $.paths['/tickets/{ticketId}/resolve'].post
    update:
      x-codeSamples:
        - lang: Python
          source: |
            # Marks the ticket resolved
            response = client.resolve_ticket(ticket_id="{{$request.path.ticketId}}")
```

- **`lang`** is the language, such as `Python` or `curl`. Add a **`label`** only to tell apart two samples in one language, and keep it short, such as `Async`; put anything longer in a comment at the top of `source`.
- **Write each value a caller fills in as an OpenAPI runtime expression in double braces:** `{{$request.path.NAME}}`, `{{$request.query.NAME}}`, `{{$request.header.NAME}}` and `{{$request.body}}`. Write every parameter, optional ones too, each optional one on a line of its own: Try it leaves out the line of one its form leaves empty.
- **Try it, the API reference's form for sending a request, escapes a value for where it goes in curl and TypeScript only.** In another language it puts the value in as it is, so place each spot where a plain value works, such as inside a string's quotes.
- **Leave out credentials.** How callers sign in differs by environment, and the Explorer adds the chosen one's headers when it shows a sample.
- **Write the address as the document's server,** such as `${TICKETS_URL}`, which each release fills in.
- **Samples are in the order generators run:** each package's after those of the packages it uses, and the set's own last ([Packages' generators](../concepts/build-and-release.md#packages-generators)). The API reference has a tab for each language and, for one with more than one sample, a second row, naming each by its label, or by the language and its place, such as `curl 2`.

### Taking settings

A package that a set should be able to configure writes a JSON Schema of its settings in its `blueprint.yaml`, as a VS Code extension declares its settings in its manifest:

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
```

A set then gives its values for the package under `packages` in its own `blueprint.yaml` (see [Settings](#settings)), validation checks them against the schema, and each of the package's generators is given them as `settings`. Files a setting names are relative to the set's `blueprint.yaml`. A `$ref` in the schema to another file is resolved against the package's `url`, so `schemas/shared.yaml` is that file among the package's contracts. Its own definitions are reached from the top of the `blueprint.yaml`, as `#/settingsSchema/$defs/NAME`. The Explorer works this way: see its [`blueprint.yaml`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/blueprint.yaml).

### A kind of contract of your own

A package can declare a type of contract the framework doesn't have, or shape its own kind of registry or config. See [Contract Types](contract-types.md).

### Depending on other packages

A package that uses another lists it in `peerDependencies`, not `dependencies`, so the set installs one copy that every package shares, as TypeSpec (Microsoft's language for describing APIs) requires of its libraries. For an example, see the `peerDependencies` of blueprint-harness's intake package, in [`packages/blueprint-harness/packages/intake/package.json`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/packages/intake/package.json).

### One domain in several packages

A domain can span packages: a team can publish one domain as several packages. Their definitions combine, so don't define the same route, resource name, event type, or operation id in two of them.

### A domain's design docs

Put a domain's own doc at the top of the package's `docs/` folder, named for the domain and the kind, such as `docs/document-management-architecture.md`. List `docs/` in the package's `files` so it ships with the package. The Explorer lists the doc under Domains and opens it from the domain's Docs tab. See [Package docs](../conventions/contract-files.md#package-docs) for where other docs go.

## Sharing schemas between domains

Two domains in separate packages sometimes need the same schema, such as a customer that orders and billing both describe. There are two ways to share it, both named in Domain-Driven Design's context mapping:

- **A shared kernel: a third package both depend on.** Put the shared schemas in their own package, list it in each domain's `peerDependencies`, and refer to its schemas by URL. Keep it small: every change to it needs both teams, since both depend on it. The framework's shared schemas work this way for every package.
- **Customer and supplier: one domain owns the schema.** When billing only reads the orders domain's customer, orders publishes the schema, and billing lists the orders package in `peerDependencies` and refers to its schema by URL.

Before sharing, check whether the schema really belongs to one domain. Many "common" schemas are one domain's, which the others refer to by id. And when a word means different things in two domains, each gets a schema of its own: sharing one would tie two models together that should change separately.
