---
description: "Every blueprint-* command the CLI installs: what it does, its options, and an example."
---

# Commands

All commands are available as bin scripts. Run them via npm scripts in your `package.json` or directly with `npx`.

## `blueprint-scaffold`

Starts the parts of a blueprint project that follow from a name, so you write what's particular to yours. One subcommand for each part; `blueprint-scaffold SUBCOMMAND --help` explains each.

```bash
# A project: blueprint.yaml, package.json, and contracts/ and docs/ folders
npx -p @codeforamerica/blueprint-cli blueprint-scaffold project --name @your-org/tickets --out ./tickets
cd tickets
npm install --save-dev @codeforamerica/blueprint-cli

# A domain: its API with its first resource, its doc, and a scenario that
# creates a record and reads it back. --states gives the resource a state machine.
npx blueprint-scaffold domain tickets --resource Ticket --states open,resolved

# Another resource in a domain
npx blueprint-scaffold resource Comment --domain tickets

# A state machine for a resource, with the states you name
npx blueprint-scaffold state-machine Comment --domain tickets --states draft,posted
```

- `project --name` is the npm package name other projects install it by. Use a scope your organization owns on npm. `--url` is only for a package other projects use: the URL prefix its files are known by, ending in `/`. It's an identifier, not an address, so it needn't be a live site, but use a domain your organization controls. See [Contract Packages](../../blueprint-core/docs/guides/contract-packages.md#writing-a-package).
- A resource's create schema includes the framework's `NewId`, so a client may choose a new record's `id`; without one, the server sets it.
- A resource has no `status` field until it has a state machine, which gives it one whose values are the machine's states, so the two can't disagree. Write the actions that move a record between states yourself: the scaffold can't know them.
- `resource` and `state-machine` add to files you've already written and keep the rest of each file as it was, comments included.
- Each subcommand refuses to overwrite a file or a resource that's already there.

## `blueprint-build`

Puts the contract set together with its overlays applied, and adds what the contracts imply, such as a request for each state machine action. It's the same for every environment; release it for each with [`blueprint-release`](#blueprint-release). An installed package can include generators, programs the build runs to make files: their contracts go under `generated/`, and what they make for people, such as the site of the [Explorer](../../blueprint-explorer/docs/concepts/explorer.md) (the website made from a contract set), under `dist/`. See [Adding to the build](../../blueprint-core/docs/guides/contract-packages.md#adding-to-the-build).

```bash
npx blueprint-build \
  --spec=./blueprint.yaml \
  --overlay=./overlays \
  --out=./build
```

`--spec` is the set's `blueprint.yaml`, which names where its contracts are and holds its settings, such as the URL its events are from; the build brings in the contract packages its `package.json` lists. A set with neither packages nor settings can be given as its folder instead (`--spec=./src`).

The build deletes `--out` first, unless it's the `--spec` folder, so the folder holds only this build. `--verbose` lists what each step of the build did, such as each overlay action it applied and each document it generated.

Overlays let you customize base contracts without forking them — add fields, change descriptions, narrow a field's values. See the [Overlay Guide](../../blueprint-core/docs/guides/overlay-guide.md), and [Contract Sets](../../blueprint-core/docs/guides/contract-sets.md) for what goes in `blueprint.yaml`.

To write only part of the set, name it with `--domain`. A domain comes with its own API and any it declares within it. It's repeatable:

```bash
npx blueprint-build --spec=./blueprint.yaml --domain=tickets --out=./build
```

Everything built from the folder afterward — its releases, the Explorer, the bundle, the mock server, clients — then covers only that part, with no flags of its own. The build chooses after applying overlays and generating endpoints, and the part stands on its own:

- **What the chosen documents reference** comes along: everything they `$ref`, and the state machines they extend.
- **The parts of [platform](../../blueprint-core/docs/concepts/platform.md) they use** come along, since nothing references them: the events API when anything publishes or hears events or sets timers, the timers document when a state machine sets one, and the registries API when a registry is kept.
- **The contract of an API a chosen one calls or references** comes along, but not its behavior. A state machine step that calls another API's operation (`call: { operationId: sendNotification }`), or a schema that `$ref`s one in another API's document, brings that API's OpenAPI document, with each operation marked `x-relationship: { type: external }`: the mock answers it only with an [HTTP stub](../../blueprint-mock-server/docs/mock-server.md#http-stubs) (a canned response a test registers) or by [routing](../../blueprint-core/docs/concepts/routing.md) it, and the Explorer shows it as external.
- **A scenario is kept** when every document it calls is kept, and not only as a called contract. It never brings in more.
- **A resource that was left out is `External`**, the name for a record outside the contracts. A relationship to it (`x-relationship`) names `resource: External` instead, and a relationship that can point at several kinds of record maps the left-out kind to `External` in its `discriminator.mapping`, so the folder validates.

A name no document declares is an error that lists the ones the set has.

## `blueprint-release`

Releases a build for each environment it's given: the build with that environment's config, as the [Twelve-Factor App](https://12factor.net/build-release-run) defines a release. It never builds again.

```bash
npx blueprint-release --spec=./build --out=./release --environment=./environments/production
```

An environment is a folder: its values in `.env`, each OpenAPI Overlay document in it an overlay, which may change only how callers sign in, its `routing.yaml`, and any other file as config to carry, such as a tool's settings for it. It's named after the folder. `--environment` is repeatable.

The `.env` gives the address of every domain in the build, one `NAME=value` line each: the build names each domain's variable in capitals with `_URL` after it, `TICKETS_URL` for `tickets`, and the framework's `platform` domain needs `PLATFORM_URL`. It also gives a value for any other `${NAME}` the contracts or overlays use. A `${NAME}` with no value stops the release. See [Releasing to an Environment](../../blueprint-core/docs/guides/releasing.md#2-give-every-domains-address). Or give one environment's files: `--env-variables`, with `--env-overlay`, `--routing` and `--config` for each; it's then named after its env file (`production.env` or `.env.production`; a plain `.env` takes its folder's name).

Each release goes in `--out`, in a folder of its environment's name, with the environment's config in `config/`: its routing, checked against the release, with each [adapter](../../blueprint-core/docs/concepts/adapters.md) module it names bundled with what it imports, and its other config files. Whatever runs a release, such as the mock server, needs nothing outside it. See [Build and Release](../../blueprint-core/docs/concepts/build-and-release.md#7-release).

To put the Explorer's site together with releases, one for each environment, so the contracts run in the page, use the Explorer's `blueprint-portal`: see [Explorer Portal](../../blueprint-explorer/docs/guides/explorer-portal.md).

## `blueprint-dereference`

Writes a copy of a build or release with every `$ref` inlined, for a tool that can't follow a `$ref` into another file. Each file keeps its path. It reads the folder that's already written, so nothing is built again, and it leaves out what generators made for people, in the build's `dist` folder. Anything already in `--out` is replaced.

```bash
npx blueprint-dereference --spec=./build --out=./dereferenced
```

## `blueprint-validate`

Checks a build or a release in one pass, with `blueprint-core`'s validator: every contract against its schema, the API conventions (such as list endpoints' paging, and a create answering `201`), that every `$ref` resolves, and the checks across contracts, such as a state machine's actions against its API and its events against the event documents. Installed packages' validators run too. It exits 1 when there's an error. See [Validation](validation.md) for the main checks.

```bash
npx blueprint-validate --spec=./build
npx blueprint-validate --spec=./release/production --routing=./environments/production/routing.yaml
```

- `--routing=FILE` also checks an environment's routing file against the contracts, and that each adapter module its `handler` entries name exists beside it.
- `-b`, `--brief` prints the counts of errors and warnings, not each finding.

## `blueprint-generate-ts-clients`

Generates typed TypeScript clients, a module for each domain, using `@hey-api/openapi-ts`. Generate them from a release, so each API's address is the environment's.

```bash
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
```

It deletes `--out` first, so the folder holds only the clients it writes.

The SDK sends requests with axios unless `--http-client=fetch` is given. The fetch client needs no dependency and takes a `fetch` of your own, which is how a page sends its calls to the [mock server running in the page](../../blueprint-mock-server/docs/mock-server.md#in-a-page). `--preserve-x-extensions` keeps `x-relationship` in the schemas the generator reads, instead of removing it first. See [API Clients](api-clients.md) for using the clients.

## `blueprint-generate-postman-collection`

Generates a Postman collection from a build or release, for testing an API against its contracts. It writes `postman-collection.json` in the `--out` folder, which it creates if it doesn't exist. The collection's `baseUrl` variable is `http://localhost:1080` unless `POSTMAN_BASE_URL` is set.

The collection is named for the set, with a folder for each domain and a folder for each resource in it. Requests for one record take its ID from the contracts' [seed records](../../blueprint-mock-server/docs/mock-server.md#seed-data) (`*-mock-data.yaml`); a resource without seed records gets only its list requests and a request for a record that doesn't exist, which expects 404. See [CI/CD for Backend](ci-cd-backend.md) for running it with Newman.

```bash
npx blueprint-generate-postman-collection --spec=./release/local --out=./postman
```

## `blueprint-export-schemas`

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

## `blueprint-evaluate`

Evaluates a compiled rules graph (`*-graph.yaml`), the one `blueprint-build` builds for each ruleset, against inputs or against each example a rules examples file declares for that ruleset. Results are returned as JSON. It exits 1, naming each, when any fact comes back as an error.

```bash
npx blueprint-evaluate --spec=./build/orders-shippingQuote-graph.yaml --input='{"order":{"subtotal":30,"weightKg":2,"destinationCountry":"US"}}'
npx blueprint-evaluate --spec=./build/orders-shippingQuote-graph.yaml --examples=./build/orders-rules-examples.yaml
```

The graph here is the `shippingQuote` ruleset of the [Rules Guide](../../blueprint-core/docs/guides/rules-guide.md). It doesn't compile rules: a rules file refers to schemas in other files, and a graph carries everything it needs.

Inputs may be partial — each fact reports whether it resolved, fell back to a declared default, or is still waiting on specific input paths.

## `blueprint-bundle-contracts`

Writes a whole contract set to one JSON file, for a browser to boot the mock
server from — or for `blueprint-mock --spec=contracts.json` to read without
walking a directory.

```bash
npx blueprint-bundle-contracts --spec=./build --out=./contracts.json
```

`--spec` is repeatable: the documents of every folder given go into one file, as one set.

Validates the set first and refuses to write a broken one unless
`--skip-validation` is passed. `$ref`s are left intact: they name other
documents in the same set, so the set is already complete, and the mock
resolves them against it, which keeps the file much smaller than inlining them
would.

`--domain=NAME` bundles one domain and what it needs: the named domains, plus
`platform`, plus everything their `$ref`s reach, so the result is
self-contained. It's repeatable. `--seed=DIR` adds a folder of seed records
(`*-mock-data.yaml`) kept outside the set; by default they're read from the
`--spec` folders.

```bash
npx blueprint-bundle-contracts --spec=./build --domain=tickets --out=./tickets.json
```
