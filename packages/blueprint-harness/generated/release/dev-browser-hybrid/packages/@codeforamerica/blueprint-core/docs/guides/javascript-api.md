---
description: "Use blueprint-core from JavaScript: find, load, build, validate and release a contract set, in Node or in a page."
---

# JavaScript API

`blueprint-core` is the JavaScript library the blueprint's
[commands](../../../blueprint-cli/docs/commands.md) and mock server are built
on: `blueprint-build` calls its `build`, and `blueprint-validate` its
`validate`. Import it when your own code needs a contract set in memory, such
as a test that checks your contracts or a page that reads them. Otherwise use
the commands, which do the same and write the results to files.

```js
import { discover, load, build, release, validate } from '@codeforamerica/blueprint-core'; // Node
import { extract, generate } from '@codeforamerica/blueprint-core/browser';                 // a page: see In a browser
import { evaluateCEL } from '@codeforamerica/blueprint-core/cel';                           // CEL: see CEL
```

## The pipeline

Each function on the main entry is one stage of the contract pipeline. Only
`discover` and `load` read your files, and none writes them: the caller writes what they
return.

```js
import { readFileSync } from 'node:fs';
import { discover, load, build, release } from '@codeforamerica/blueprint-core';

const docs = discover('./blueprint.yaml').map(load);
// build takes overlays as their content, not as Docs.
const overlays = discover('./overlays', 'overlay').map((doc) => load(doc).content);

// The build, once, for every environment. built.validation is its check;
// built.files, what installed packages' generators add.
const built = build(docs, { overlays });

// Its release for one environment, without building again.
const released = release(built.docs, {
  overlays: discover('./environments/production', 'overlay').map((doc) => load(doc).content),
  envFile: readFileSync('environments/production/.env', 'utf8'),
  env: process.env,
});
```

## Functions

- `discover(path, type?)`: finds contract files on disk, each with its type,
  domain and URL; `type` keeps only that type.
- `load(file)`: reads and parses a file `discover` returned into a [`Doc`](#doc).
- `build(docs, options?)`: the [build](#build).
- `release(docs, environment?)`: a build's [release](#release) for one
  environment.
- `validate(docs)`: the set's [validation](#validation).
- `generate(docs, type, options?)`: derives an artifact: `graph`, `postman`,
  or [`artifact`](#a-contract-set-as-one-file).
- `extract(docs, type, options?)`: reads out a fact the documents already
  state: `relationships`, `state-machines`, `compositions`, `rules`,
  `sla-types`, `metrics`, `config`, `registries`, `examples`, `operations`,
  `references`; or, from an artifact, `docs`.

```js
discover('./blueprint.yaml');
// a set's blueprint.yaml: the files in its sources, the framework's, and those of the
// contract packages its package.json uses, each package's blueprint.yaml as type package
discover('./build');                 // a build (it has .blueprint/manifest.yaml): only its files
discover('./overlays', 'overlay');   // any other folder: its own files and the framework's

extract(docs, 'operations');         // { all, repeated, byId }
generate(built.docs, 'graph');       // each ruleset compiled into the graph an evaluator runs
generate(built.docs, 'postman');     // a Postman collection exercising every endpoint
```

## Doc

A `Doc` is plain data, the same that a validator or generator in any language
reads as JSON:

```js
const [doc] = discover('./blueprint.yaml').map(load);
// path, relativePath
// url          the URL its package gives it, or null
// package      the npm name of the package it comes from
// repository   where it is in its package's repository, from package.json's repository, or null
// type, domain
// api          the API within its domain an OpenAPI or AsyncAPI document belongs to,
//              from info.x-api, or null for the domain's own
// protocols    what its API is reached over, such as ['http']
// adapter      whether it describes an outside service's API, through an adapter
// content      the parsed file
// refs         every $ref in it
// model        its normalized view, or null

doc.content = {};                                        // throws: a Doc is frozen
const changed = load({ ...doc, content: newContent });   // reads no file; works out refs and model again
// A copy made without load, { ...doc, content }, keeps the old refs and model.
// Following a $ref into another document needs the set: extract(docs, 'references').
```

See [adapters](../concepts/adapters.md).

## Build

`build(docs, { overlays, settings, domains })` puts the set together, the same
for every environment:

```js
const built = build(docs, {
  overlays,                  // the set's own overlays, as content; only those
  settings,                  // default: the settings in the set's blueprint.yaml
  domains: ['tickets'],      // keep only these domains, with what they need
});
// built: { docs, warnings, applied, manifest, files, validation }
```

It loads the set, runs installed packages' `build:load`
[generators](contract-packages.md#adding-to-the-build), then these passes in
order, each taking the whole set and returning it:

1. **Overlays**: applies the overlays, adding, updating, or removing fields.
1. **`build:overlay` generators**.
1. **Generated documents**: adds the API document beside each rules file, the
   events AsyncAPI document beside each OpenAPI document, and the endpoints
   compositions, rulesets and state machine actions imply. Built from the
   contracts as the overlays leave them, they follow whatever the overlays
   changed.
1. **Addresses**: gives every API one server, a placeholder named for its
   domain (`${TICKETS_URL}`), or for its API on an adapter, which release fills
   in; servers a contract declares are replaced, with a warning.
1. **Enum sources**: fills enums declared with `x-enum-source` from the
   contract that owns the values, such as a state machine's states.
1. **Polymorphic references**: writes the resources a `Polymorphic` id field
   can name, from the registry its type field names.
1. **Emit types**: gives each event a state machine emits by name alone its
   full type, `{domain}.{resource}.{event}`.
1. **Relationships**: adds links to, or copies of, the records id fields name,
   on response schemas, as each field's `x-relationship` and the set's
   `relationships.style` say.
1. **Domains**: keeps only the domains `domains` names, with what they need.
1. **Graphs**: compiles each ruleset into the graph an evaluator runs.
1. **`build:core` generators**.

Then it validates the result and, when it passes, runs `build:validate`
generators. It leaves every `${VAR}` as written, carries it into what it
generates, and requires no sign-in on any API.

## Release

`release(docs, { overlays, envFile, env })` releases a build for one
environment without building again, as `blueprint-release` does. It runs in
Node only, since generators are commands:

```js
const released = release(built.docs, {
  overlays,   // the environment's: may change only how callers sign in
              // (the framework's components/security-schemes.yaml); throws on anything else
  envFile,    // the text of its env file, NAME=value lines; it reads no file
  env,        // overrides a name the env file declares, such as process.env
});
// A whole-value placeholder takes its value's type; one with no value throws.
// Every domain API then requires the release's sign-in.
// released: { docs, warnings, applied, validation, files }, files from installed
// packages' release generators, run only when validation passes.
```

## Validation

`validate(docs)` checks the set against its schemas, and that its contracts
agree with each other, such as a state machine naming fields its resource has:

```js
const { ok, results, report } = validate(docs);
// ok        false when any document has an error
// results   for each document: path, type, ok, errors, warnings;
//           each finding: rule, message, path
// report    the text blueprint-validate prints
```

Every rule is in [Validation](../concepts/validation.md). The mock server checks
each request against its schema as it serves it.

## A contract set as one file

An artifact is a whole contract set as one JSON value, which a page can load
without a filesystem.
[`blueprint-bundle-contracts`](../../../blueprint-cli/docs/commands.md#blueprint-bundle-contracts)
is this with validation and a command line around it:

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { discover, load, generate, extract } from '@codeforamerica/blueprint-core';

const artifact = generate(discover('./build').map(load), 'artifact');
// { domains: ['tickets'] } as a third argument keeps the named domains, platform,
// and every document their $refs reach, directly or through others.
writeFileSync('contracts.json', JSON.stringify(artifact));

// Elsewhere, in Node or in a browser, with the file's text however it got there:
const docs = extract(JSON.parse(readFileSync('contracts.json', 'utf8')), 'docs');
// Docs again, with refs and model worked out again, so the set behaves like one
// read from disk. Each path equals its relativePath: the artifact records each
// document's place in the set, nothing about the machine that wrote it, so take
// the last segment for a filename. Its manifest, each package's folder and URL
// prefix, gives each document its url back. $refs stay as written: they name
// documents in the same set, and inlining them would make the file several
// times larger.
```

## In a browser

The `./browser` export is the functions that need no filesystem: `extract`,
`generate`, `load`, `validateRouting` and `typeDescription`. In a page, import
them from there, not from the main entry: a bundler follows every import of a
module before dropping unused ones, so the main entry's `discover` fails a
page's build even when the page imports only `extract`.

```js
import { extract, generate, load, validateRouting, typeDescription } from '@codeforamerica/blueprint-core/browser';

load({ ...doc, content });   // makes a Doc from content in hand; reads no file

// Checks a routing file against the contract set: { errors, warnings, entries }.
validateRouting({ routing: [{ domain: 'tickets', to: 'https://tickets.example.org' }] }, docs);

typeDescription('state-machine');
// "A resource's states, and what it does when acted on or when an event arrives."
```

The main entry re-exports `./browser`, so the two have the same functions.
`build`, `release` and `validate` aren't in it, since they read files this
package ships, such as the schemas to validate against. See
[Routing](../concepts/routing.md).

## CEL

The `./cel` export evaluates the [CEL](https://cel.dev/) expressions contracts
use in guards, filters, conditions and rules, with the same implementation
validation and the mock server use:

```js
import { evaluateCEL, celSyntaxError, inputOf } from '@codeforamerica/blueprint-core/cel';

evaluateCEL('item.status == "open"', { item: { status: 'open' } });   // true
celSyntaxError('item.status ==');   // why it isn't CEL: "<input>:1:13: found = but expecting end of input"
celSyntaxError('1 + 1');            // null

// Which input a list fact's items come from, in a compiled ruleset graph;
// null when the expression makes new items.
const graph = {
  inputs: { '$.months[]': {} },
  facts: { reviewMonths: { as: 'month', expression: 'months.filter(m, m.monthsBefore <= 1)' } },
};
inputOf(graph, 'reviewMonths');   // '$.months[]'
```
