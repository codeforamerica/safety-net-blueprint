# @codeforamerica/blueprint-core

> The library under the blueprint's tools: finds, builds, checks and releases contracts

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-core.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-core)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-core.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What It Does

`blueprint-core` is the library under the blueprint's tools: it finds, builds, validates and releases a [contract set](docs/guides/contract-sets.md), and holds the framework's own schemas and contracts. `blueprint-cli` and `blueprint-mock-server` are built on it. Most people use those rather than importing `blueprint-core` directly.

## Usage

Each function on the main entry is one stage of the contract pipeline:

```js
import { readFileSync } from 'node:fs';
import { discover, load, build, release } from '@codeforamerica/blueprint-core';

const docs = discover('./blueprint.yaml').map(load);
const overlays = discover('./overlays', 'overlay').map(load);

// The build, once, for every environment: put together, validated, and what
// installed packages' generators add (built.validation, built.files).
const built = build(docs, { overlays });

// Its release for one environment, without building again: how its callers
// sign in, where that differs, and its values for the ${VAR}s; validated, and
// what installed packages' release generators add (released.validation,
// released.files).
const released = release(built.docs, {
  overlays: discover('./environments/production', 'overlay').map(load),
  envFile: readFileSync('environments/production/.env', 'utf8'),
  env: process.env,
});
```

| Function | Description |
|----------|-------------|
| `discover(path, type?)` | Find contract files on disk, each with its type, domain and URL. Optionally filtered to one type. For a set's `blueprint.yaml`, that's the files in its `sources`, the framework's, and those of the contract packages its `package.json` says it uses, with each package's `blueprint.yaml` as type `package`; for any other folder that isn't built, its own files and the framework's; for a build (a folder with `.blueprint/manifest.yaml`), only the build's files |
| `load(file)` | Parse what `discover` returned into a `Doc` |
| `generate(docs, type, opts?)` | Derive an artifact: `graph`, `postman`, or `artifact` |
| `extract(docs, type, opts?)` | Read out a fact the documents already state: `relationships`, `state-machines`, `compositions`, `rules`, `sla-types`, `metrics`, `config`, `registries`, `examples`, `operations`, `references`; or, from an artifact, `docs` |
| `build(docs, opts)` | The build: apply the passes below, with installed packages' `build:load`, `build:overlay` and `build:core` generators at the points they're named for, validate the result, and, when it passes, run their `build:validate` generators. Its options are `overlays`, the set's own overlays; `settings`, by default the set's `blueprint.yaml`'s; and `domains`, to keep only those domains |
| `release(docs, environment)` | A build's release for one environment, validated, and, when it passes, with what installed packages' `release` generators add. In Node only, since generators are commands |
| `validate(docs)` | Check the set against its schemas, and check that its contracts agree with each other, such as a state machine naming fields its resource has |

Only `discover` reads the filesystem for input, and only the caller writes output. Everything between operates on documents already in memory.

A `Doc` is plain data: `path`, `relativePath`, `url` (the URL its package gives it, or null), `package` (the npm name of the package it comes from), `repository` (where it is in its package's repository, from the package.json's `repository`, or null), `type`, `domain`, `api` (the API within its domain an OpenAPI or AsyncAPI document belongs to, from `info.x-api`, or null for the domain's own), `protocols` (what its API is reached over, such as `['http']`), `adapter` (whether it describes an outside service's API, through an [adapter](docs/concepts/adapters.md)), the parsed `content`, `refs` (every `$ref` in it) and `model` (its normalized view, or null). The same data is what a validator or generator in any language reads as JSON. `refs` and `model` are worked out from the content when the `Doc` is made, so to change a document's content, make it again with `load({ ...doc, content })`, which reads no file; a copy with new content keeps the old `refs` and `model`. A `Doc` is frozen, so assigning one of its fields throws. Following a `$ref` into another document needs the set: `extract(docs, 'references')`.

### Build

`build` runs these passes in order, each taking the whole set and returning it:

| Pass | Description |
|------|-------------|
| **Overlays** | Applies the overlays to the contracts: adding, updating, or removing fields |
| **`build:overlay` generators** | Runs installed packages' generators of that phase |
| **Generated documents** | Adds the API document beside each rules file, the events AsyncAPI document beside each OpenAPI document, and the endpoints compositions, rulesets and state machine actions imply |
| **Addresses** | Gives every API one server, a placeholder named for its domain (`${TICKETS_URL}`), or for its API on an adapter, which release fills in from the environment's env file; servers a contract declares are replaced, with a warning |
| **Enum sources** | Fills enums declared with `x-enum-source` from the contract that owns the values, such as a state machine's states |
| **Polymorphic references** | Writes the resources a `Polymorphic` id field can name, from the registry its type field names |
| **Emit types** | Gives each event a state machine emits by name alone its full type, `{domain}.{resource}.{event}` |
| **Relationships** | Adds links to, or copies of, the records id fields name, on response schemas, as each field's `x-relationship` and the set's `relationships.style` say |
| **Domains** | Keeps only the domains `domains` names, with what they need, when it's given |
| **Graphs** | Compiles each ruleset into the graph an evaluator runs |
| **`build:core` generators** | Runs installed packages' generators of that phase |

Before these, the set is loaded and `build:load` generators run. After them, the set is validated, and, when it passes, `build:validate` generators run.

`build` is the build, the same for every environment. It leaves every `${VAR}` as written, and carries it into what it generates, and requires no sign-in on any API. `release(docs, { overlays, envFile, env })` releases it for one environment without building again, as `blueprint-release` does: the environment's overlay, which may change only how callers sign in (the framework's `components/security-schemes.yaml`), and throws if it changes anything else; then its values for every `${VAR}`, read from `envFile`, the text of its env file of `NAME=value` lines, with `env` overriding a name the file declares; a whole-value placeholder takes its value's type, and one with no value throws; then every domain API requires the release's sign-in. It reads no file: the caller passes the text.

Right after the set's overlays, `build` adds what the contracts generate: the API document beside each rules file, the events AsyncAPI beside each OpenAPI document, and the endpoints compositions, rulesets and state machine actions imply. Built from the contracts as the overlays leave them, they follow whatever the overlays changed. Pass only the set's own overlays.

### A contract set as one file

An artifact is a whole contract set as one JSON value, which a page can load
without a filesystem. `generate(docs, 'artifact')` makes one, and
`extract(artifact, 'docs')` reads it back:

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { discover, load, generate, extract } from '@codeforamerica/blueprint-core';

const artifact = generate(discover('./build').map(load), 'artifact');
writeFileSync('contracts.json', JSON.stringify(artifact));

// Elsewhere, in Node or in a browser, with the file's text however it got there:
const contracts = readFileSync('contracts.json', 'utf8');
const docs = extract(JSON.parse(contracts), 'docs');
```

The documents come back with their methods rebuilt, which JSON cannot carry,
so a set read from a file behaves like one walked off disk. An artifact records
each document's place in the set and nothing about the machine that wrote it, so
`path` is the same as `relativePath` on the way back — readers that want a
filename take the last segment either way. It also carries the set's
`manifest`, the folder and URL prefix of each package in it, so each document
gets its `url` back. `$ref`s are left as they are: they name other documents in the same set, so
the set is already complete, and inlining them would make the file several
times larger.

For one domain and what it refers to, pass `{ domains: ['tickets'] }`: the
named domains, `platform`, and every document their `$ref`s reach, directly
or through others, so the result stands on its own.

`blueprint-cli`'s `blueprint-bundle-contracts` is this with validation and a
command line around it.

### In a browser

The `./browser` export is the functions that need no filesystem: `extract`,
`generate`, `load`, `validateRouting` and `typeDescription`. Its `load` only
makes a `Doc` from content in hand, `load({ ...doc, content })`, and reads no
file.

```js
import { extract, generate } from '@codeforamerica/blueprint-core/browser';
```

Import them from `./browser`, not from the main entry, in a page: a bundler
follows every import of a module before dropping unused ones, so the main
entry's `discover` fails a page's build even when the page imports only
`extract`. The main entry re-exports `./browser`, so the two have the same
functions. `build`, `release` and `validate` aren't in it, since they read
files this package ships, such as the schemas to validate against.

`validateRouting(document, contracts)` checks a [routing](docs/concepts/routing.md)
file against the contract set, and `typeDescription(type)` says in a sentence
what a contract type is.

### CEL

The `./cel` export evaluates the [CEL](https://cel.dev/) expressions contracts
use, in guards, filters, conditions and rules, with the same implementation
validation and the mock server use: `evaluateCEL(expr, context)`;
`celSyntaxError(expr)`, which returns why an expression isn't CEL, or null; and
`inputOf(graph, factPath)`, which says which input a list fact's items come
from in a compiled ruleset graph, such as `$.order.parcels[]`, or null when
the expression makes new items.

### Validation

| Feature | Description |
|---------|-------------|
| **JSON Schema** | Every contract against the schema its `$schema` declares |
| **Design patterns** | List response shapes, pagination parameters, and `x-relationship` on every field that holds another record's id |
| **State machines** | Each machine on its own, and against the other contracts: the fields, enum values and endpoints it names |
| **Rules** | Ruleset inputs, outputs, and fact dependencies |
| **Events** | Emitted and subscribed event types against the channels declared for them |
| **Annotations** | Annotation keys against the fields they describe |
| **Field references** | SLA type and metric field paths against the schemas they point at |
| **Examples** | Each API's inline examples against the schemas they illustrate |
| **References** | Every `$ref` and `x-relationship.resource` against the document or schema it names |

Every contract type is either validated or explicitly reported as having no validator, so a type nobody checks surfaces as a gap rather than passing silently.

A reference that names something not in the set is an error, not a warning: a `$ref` to a missing document, or an `x-relationship.resource` naming no schema.

The mock server checks each request against its schema as it serves it.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/CHANGELOG.md) for release history.

## Documentation

- [Getting started](docs/getting-started/README.md): what the blueprint is, a glossary, and a walkthrough from an empty folder to a domain you can try.
- [Concepts](docs/concepts/README.md): how the blueprint works and why.
- [Guides](docs/guides/README.md): how to do one task, such as setting up a contract set or writing an overlay.
- [Conventions](docs/conventions/README.md): the rules for writing contracts.
- [Patterns](docs/patterns/README.md): ways to design the parts contracts describe.
- [Decisions](docs/decisions/): the design decisions behind the framework, and why.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
