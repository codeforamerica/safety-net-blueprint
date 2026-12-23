# @codeforamerica/blueprint-cli

> Command-line tools for the Blueprint framework: start a project, build and release a contract set, check it, and generate clients and other files from it

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-cli.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-cli)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-cli.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-cli
```

## Typical Workflow

### Building a new domain

1. [Scaffold](#blueprint-scaffold) a project, then a domain with its first resource, more resources and state machines as needed
2. [Build](#blueprint-build) the [contract set](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-sets.md), with its overlays, adding a request for each state machine action
3. [Release](#blueprint-release) the build for each environment
4. [Validate](#blueprint-validate) a release
5. [Generate TypeScript clients](#blueprint-generate-ts-clients) and/or a [Postman collection](#blueprint-generate-postman-collection) from it

For the full domain authoring workflow — including state machines, annotations, overlays, and compositions — see [Getting Started: Building a New Domain](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/getting-started/new-domain-builders.md).

### Using domains from a contract package

A contract package holds domains for other projects to use. Install it, list it in your set, and change its contracts with overlays: see [Contract Packages](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-packages.md). For the safety-net contracts, an example set of domains for government benefits, see [its README](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/safety-net-contracts/README.md).

## Commands

All commands are available as bin scripts. Run them via npm scripts in your `package.json` or directly with `npx`.

### `blueprint-scaffold`

Starts the parts of a blueprint project that follow from a name, so you write what's particular to yours. One subcommand for each part; `blueprint-scaffold SUBCOMMAND --help` explains each.

```bash
# A project: blueprint.yaml, package.json, and contracts/ and docs/ folders
npx -p @codeforamerica/blueprint-cli blueprint-scaffold project --name @your-org/tickets --out ./tickets

# A domain: its API with its first resource, its doc, and a scenario that
# creates a record and reads it back. --states gives the resource a state machine.
npx blueprint-scaffold domain tickets --resource Ticket --states open,resolved

# Another resource in a domain
npx blueprint-scaffold resource Comment --domain tickets

# A state machine for a resource, with the states you name
npx blueprint-scaffold state-machine Comment --domain tickets --states draft,posted
```

- `project --name` is the npm package name other projects install it by. Use a scope your organization owns on npm. `--url` is only for a package other projects use: the URL prefix its files are known by, ending in `/`. It's an identifier, not an address, so it needn't be a live site, but use a domain your organization controls. See [Contract Packages](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-packages.md#writing-a-package).
- A resource has no `status` field until it has a state machine, which gives it one whose values are the machine's states, so the two can't disagree. Write the actions that move a record between states yourself: the scaffold can't know them.
- `resource` and `state-machine` add to files you've already written and keep the rest of each file as it was, comments included.
- Each subcommand refuses to overwrite a file or a resource that's already there.

### `blueprint-build`

Puts the contract set together with its overlays applied, and adds what the contracts imply, such as a request for each state machine action. It's the same for every environment; release it for each with [`blueprint-release`](#blueprint-release). An installed package can include generators, programs the build runs to make files: their contracts go under `generated/`, and what they make for people, such as the Explorer's site, under `dist/`. See [Adding to the build](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-packages.md#adding-to-the-build).

```bash
npx blueprint-build \
  --spec=./blueprint.yaml \
  --overlay=./overlays \
  --out=./build
```

`--spec` is the set's `blueprint.yaml`, which names where its contracts are and holds its settings, such as the URL its events are from; the build brings in the contract packages its `package.json` lists. A set with neither packages nor settings can be given as its folder instead (`--spec=./src`).

Overlays let you customize base contracts without forking them — add fields, change descriptions, narrow a field's values. See the [Overlay Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/overlay-guide.md), and [Contract Sets](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-sets.md) for what goes in `blueprint.yaml`.

To write only part of the set, name it with `--domain`. A domain comes with its own API and any it declares within it. It's repeatable:

```bash
npx blueprint-build --spec=./blueprint.yaml --domain=tickets --out=./build
```

Everything built from the folder afterward — its releases, the Explorer, the bundle, the mock server, clients — then covers only that part, with no flags of its own. The build chooses after applying overlays and generating endpoints, and the part stands on its own:

- **What the chosen documents reference** comes along: everything they `$ref`, and the state machines they extend.
- **The parts of [platform](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/platform.md) they use** come along, since nothing references them: the events API when anything publishes or hears events or sets timers, the timers document when a state machine sets one, and the registries API when a registry is kept.
- **The contract of an API a chosen one calls or references** comes along, but not its behavior. A state machine step that calls another API's operation (`call: { operationId: sendNotification }`), or a schema that `$ref`s one in another API's document, brings that API's OpenAPI document, with each operation marked `x-relationship: { type: external }`: the mock answers it only with an HTTP stub or by [routing](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/routing.md) it, and the Explorer shows it as external.
- **A scenario is kept** when every document it calls is kept, and not only as a called contract. It never brings in more.
- **A resource that was left out is `External`**, the name for a record outside the contracts. A relationship to it (`x-relationship`) names `resource: External` instead, and a relationship that can point at several kinds of record maps the left-out kind to `External` in its `discriminator.mapping`, so the folder validates.

A name no document declares is an error that lists the ones the set has.

### `blueprint-release`

Releases a build for each environment it's given: the build with that environment's config, as the [Twelve-Factor App](https://12factor.net/build-release-run) defines a release. It never builds again.

```bash
npx blueprint-release --spec=./build --out=./release --environment=./environments/production
```

An environment is a folder: its values in `.env`, each OpenAPI Overlay document in it an overlay, which may change only how callers sign in, its `routing.yaml`, and any other file as config to carry, such as a tool's settings for it. It's named after the folder. `--environment` is repeatable. Or give one environment's files: `--env-variables`, with `--env-overlay`, `--routing` and `--config` for each; it's then named after its env file (`production.env` or `.env.production`; a plain `.env` takes its folder's name).

Each release goes in `--out`, in a folder of its environment's name, with the environment's config in `config/`: its routing, checked against the release, with each [adapter](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/adapters.md) module it names bundled with what it imports, and its other config files. Whatever runs a release, such as the mock server, needs nothing outside it. See [Build and Release](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/build-and-release.md#7-release).

### `blueprint-dereference`

Writes a copy of a build or release with every `$ref` inlined, for a tool that can't follow a `$ref` into another file. Each file keeps its path. It reads the folder that's already written, so nothing is built again, and it leaves out what generators made for people, in the build's `dist` folder.

```bash
npx blueprint-dereference --spec=./build --out=./dereferenced
```

### `blueprint-validate`

Checks a build or a release in one pass, with `blueprint-core`'s validator: every contract against its schema, the API conventions (such as list endpoints' paging, and a create answering `201`), that every `$ref` resolves, and the checks across contracts, such as a state machine's actions against its API and its events against the event documents. Installed packages' validators run too. It exits 1 when there's an error. See [Validation](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/docs/validation.md) for the main checks.

```bash
npx blueprint-validate --spec=./build
npx blueprint-validate --spec=./release/production --routing=./environments/production/routing.yaml
```

- `--routing=FILE` also checks an environment's routing file against the contracts, and that each adapter module its `handler` entries name exists beside it.
- `-b`, `--brief` prints the counts of errors and warnings, not each finding.

### `blueprint-generate-ts-clients`

Generates typed TypeScript clients, a module for each domain, using `@hey-api/openapi-ts`. Generate them from a release, so each API's address is the environment's.

```bash
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
```

The SDK sends requests with axios unless `--http-client=fetch` is given. The fetch client needs no dependency and takes a `fetch` of your own, which is how a page sends its calls to the in-page mock server. `--preserve-x-extensions` keeps `x-relationship` in the schemas the generator reads, instead of removing it first. See [API Clients](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/docs/api-clients.md) for using the clients.

### `blueprint-generate-postman-collection`

Generates a Postman collection from a build or release, for testing an API against its contracts. `--out` is the file to write, or a folder that already exists, which gets `postman-collection.json`. The collection's `baseUrl` variable is `http://localhost:1080` unless `POSTMAN_BASE_URL` is set. See [CI/CD for Backend](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/docs/ci-cd-backend.md) for running it with Newman.

```bash
npx blueprint-generate-postman-collection --spec=./release/local --out=./postman-collection.json
```

### `blueprint-export-schemas`

Exports component schemas from built OpenAPI specs as standalone JSON Schema files. Useful when downstream tooling — form renderers, validators, non-TypeScript clients — needs JSON Schema but not the full OpenAPI spec.

```bash
npx blueprint-export-schemas --spec=./build --out=./schemas
```

Output is organized by domain:

```
schemas/
  tickets/
    Ticket.json
    TicketCreate.json
    ...
```

Each folder is named for the `info.x-domain` of the OpenAPI documents it comes from; a document without one is an error.

### `blueprint-evaluate`

Evaluates a compiled rules graph (`*-graph.yaml`), the one `blueprint-build` builds for each ruleset, against inputs or against each example a rules examples file declares for that ruleset. Results are returned as JSON. It exits 1, naming each, when any fact comes back as an error.

```bash
npx blueprint-evaluate --spec=./build/orders-shippingQuote-graph.yaml --input='{"order":{"subtotal":30,"weightKg":2,"destinationCountry":"US"}}'
npx blueprint-evaluate --spec=./build/orders-shippingQuote-graph.yaml --examples=./build/orders-rules-examples.yaml
```

The graph here is the `shippingQuote` ruleset of the [Rules Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/rules-guide.md). It doesn't compile rules: a rules file refers to schemas in other files, and a graph carries everything it needs.

Inputs may be partial — each fact reports whether it resolved, fell back to a declared default, or is still waiting on specific input paths.

### `blueprint-bundle-contracts`

Writes a whole contract set to one JSON file, for a browser to boot the mock
server from — or for `blueprint-mock --spec=contracts.json` to read without
walking a directory.

```bash
npx blueprint-bundle-contracts --spec=./build --out=./contracts.json
```

Validates the set first and refuses to write a broken one unless
`--skip-validation` is passed. `$ref`s are left intact: they name other
documents in the same set, so the set is already complete, and the mock
resolves them against it, which keeps the file much smaller than inlining them
would.

`--domain=NAME` bundles one domain and what it needs: the named domains, plus
`platform`, plus everything their `$ref`s reach, so the result is
self-contained. It's repeatable. `--seed=DIR` adds a folder of seed records
(`*-mock-data.yaml`) kept outside the set; by default they're read from
`--spec`.

```bash
npx blueprint-bundle-contracts --spec=./build --domain=tickets --out=./tickets.json
```

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/CHANGELOG.md) for release history.

## Documentation

See the [Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
