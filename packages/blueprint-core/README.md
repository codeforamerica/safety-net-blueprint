# @codeforamerica/blueprint-core

> Blueprint framework core — contract resolution and validation

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-core.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-core)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-core.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What It Does

`blueprint-core` is the domain-agnostic runtime library underlying the Blueprint toolkit. It provides the core primitives used by `blueprint-cli` and `blueprint-mock-server`. Most consumers will use those packages rather than importing `blueprint-core` directly.

## Usage

The package has a single entry point. Everything on it describes one stage of the contract pipeline:

```js
import { readFileSync } from 'node:fs';
import { discover, load, generate, extract, build, release } from '@codeforamerica/blueprint-core';

const docs = discover(contractsDir).map(load);

// The build, once, for every environment: put together, validated, and what
// installed packages' generators add (built.validation, built.files).
const built = build(docs, { overlays: stateOverlays });

// Its release for one environment, without building again: how its callers
// sign in, where that differs, and its values for the ${VAR}s; validated, and
// what installed packages' release generators add (released.validation,
// released.files).
const released = release(built.docs, {
  overlays: [productionOverlay],
  envFile: readFileSync('environments/production.env', 'utf8'),
  env: process.env,
});
```

| Function | Description |
|----------|-------------|
| `discover(path, type?)` | Find contract files on disk, each with its type, domain and URL. Optionally filtered to one type. For a set's `blueprint.yaml`, that's the files in its `sources`, the framework's, and those of the contract packages its `package.json` says it uses, with each package's `blueprint.yaml` as type `package`; for any other folder that isn't built, its own files and the framework's; for a build (a folder with `.blueprint/manifest.yaml`), only the build's files |
| `load(file)` | Parse what `discover` returned into a `Doc` |
| `generate(docs, type, opts?)` | Derive an artifact: `overlay`, `graph`, `postman`, or `artifact` |
| `extract(docs, type, opts?)` | Read out a fact the documents already state: `relationships`, `state-machines`, `compositions`, `rules`, `sla-types`, `metrics`, `config`, `registries`, `examples`, `operations`, `references` |
| `build(docs, opts)` | The build: apply the passes below, with installed packages' `build:load`, `build:overlay` and `build:core` generators at the points they're named for, validate the result, and, when it passes, run their `build:validate` generators. `resolve`, its former name, is deprecated |
| `release(docs, environment)` | A build's release for one environment, validated, and, when it passes, with what installed packages' `release` generators add. In Node only, since generators are commands |
| `validate(docs)` | Check the set against its schemas and cross-artifact rules |

Only `discover` reads the filesystem for input, and only the caller writes output. Everything between operates on documents already in memory.

A `Doc` is plain data: `path`, `relativePath`, `url` (the URL its package gives it, or null), `package` (the npm name of the package it comes from), `repository` (where it is in its package's repository, from the package.json's `repository`, or null), `type`, `domain`, the parsed `content`, `refs` (every `$ref` in it) and `model` (its normalized view, or null). The same data is what a validator or generator in any language reads as JSON. `refs` and `model` are worked out from the content when the `Doc` is made, so to change a document's content, make it again with `load({ ...doc, content })`, which reads no file; a copy with new content keeps the old `refs` and `model`. A `Doc` is frozen, so assigning one of its fields throws. Following a `$ref` into another document needs the set: `extract(docs, 'references')`.

### Build

Passes run in order, each taking the whole set and returning it.

| Pass | Description |
|------|-------------|
| **Overlay application** | Applies overlay actions to base specs — adding, updating, or removing fields |
| **Addresses** | Gives every API one server, a placeholder named for its context (`${INTAKE_URL}`), or for its API on an adapter, which release fills in from the environment's env file; servers a contract declares are replaced, with a warning |
| **Enum injection** | Fills enums declared with `x-enum-source` from the contract that owns the values |
| **Emit types** | Gives each event a state machine emits by name alone its full type, `{domain}.{resource}.{event}` |
| **Cross-domain relationships** | Expands foreign key fields into linked or embedded related resources on response schemas |

`build` is the build, the same for every environment. It leaves every `${VAR}` as written, and carries it into what it generates, and requires no sign-in on any API. `release(docs, { overlays, envFile, env })` releases it for one environment without building again, as `blueprint-release` does: the environment's overlay, which may change only how callers sign in (the framework's `components/security-schemes.yaml`), and throws if it changes anything else; then its values for every `${VAR}`, read from `envFile`, the text of its env file of `NAME=value` lines, with `env` overriding a name the file declares; a whole-value placeholder takes its value's type, and one with no value throws; then every domain API requires the release's sign-in. It reads no file: the caller passes the text.

Right after the state's overlays, `build` adds what the contracts generate: the API document beside each rules file, the events AsyncAPI beside each OpenAPI document, and the endpoints compositions, rulesets and state machine actions imply. Built from the contracts as the state has them, they follow whatever its overlays changed. Pass only the state's overlays.

### A contract set as one file

`generate(docs, 'artifact')` reduces a set to data, and `extract(artifact,
'docs')` reads it back:

```js
import { discover, load, generate, extract } from '@codeforamerica/blueprint-core';

const artifact = generate(discover(dir).map(load), 'artifact');
writeFileSync('contracts.json', JSON.stringify(artifact));

// Elsewhere — in Node, or in a browser:
const docs = extract(JSON.parse(contracts), 'docs');
```

The documents come back with their methods rebuilt, which JSON cannot carry,
so a set read from a file behaves like one walked off disk. An artifact records
each document's place in the set and nothing about the machine that wrote it, so
`path` is the same as `relativePath` on the way back — readers that want a
filename take the last segment either way. It also carries the set's
`manifest`, the folder and URL prefix of each package in it, so each document
gets its `url` back. `$ref`s are left intact: they name other documents in the same set, so
the set is already complete, and inlining them is the difference between a
0.67 MB file and a 3.95 MB one.

For one domain and what it references, pass `{ domains: ['intake'] }` — the
named domains plus `platform` plus the transitive closure of their refs, so
the result is self-contained.

`blueprint-cli`'s `blueprint-bundle-contracts` is this with validation and a
command line around it.

### In a browser

`extract` and `generate` need no filesystem, and the `./browser` export is
those two alone:

```js
import { extract, generate } from '@codeforamerica/blueprint-core/browser';
```

A separate subpath rather than a condition on `"."`, because this is a smaller
surface and not a second implementation — importing `discover` from it should
fail at the import rather than resolve to `undefined` and break somewhere
unrelated.

Importing them from `"."` does not work in a browser, and the reason is worth
knowing: a bundler resolves every import in a module graph *before* it
tree-shakes, so `index.js` re-exporting `discover` is enough to fail a page
build even when the consumer imports nothing but `extract`. The main entry
re-exports `./browser`, so the two cannot drift.

`discover` and `load` are absent because they read a directory. `build` and
`validate` are absent for a different reason: they read resources this package
ships — the schemas to validate against, overlay documents — rather than
anything the caller supplies. Bundling those the way contracts are bundled
would make both portable.

### Validation

| Feature | Description |
|---------|-------------|
| **JSON Schema** | Every contract against the schema its `$schema` declares |
| **Design patterns** | List response shapes, pagination parameters, and foreign key annotation requirements |
| **State machines** | Within-file consistency and cross-artifact correctness — referenced fields, enum values, and endpoints |
| **Rules** | Ruleset inputs, outputs, and fact dependencies |
| **Events** | Emitted and subscribed event types against the channels declared for them |
| **Annotations** | Annotation keys against the fields they describe |
| **Field references** | SLA type and metric field paths against the schemas they point at |
| **References** | Every `$ref` and `x-relationship.resource` against the document or schema it names |

Every contract type is either validated or explicitly reported as having no validator, so a type nobody checks surfaces as a gap rather than passing silently.

A reference that names something not in the set is an error, not a warning. A `$ref` to a missing document, or an `x-relationship.resource` naming no schema, used to be either ignored or reported as a warning during resolution — which is how 56 broken refs and five inert relationships survived in this repo's own contracts. Canonical `https://contracts.codeforamerica.org/...` refs are exempt: they resolve through the schema registry rather than by path.

OpenAPI structural validation and example-data validation live in `blueprint-mock-server`, which is what serves them.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/CHANGELOG.md) for release history.

## Documentation

See the [Safety Net Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
