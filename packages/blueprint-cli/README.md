# @codeforamerica/blueprint-cli

> CLI tooling for the Blueprint framework — validate, build, release, scaffold, and generate artifacts across all contract types

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-cli.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-cli)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-cli.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-cli
```

## Typical Workflow

### Building a new domain

1. [Scaffold](#blueprint-scaffold-api) a new spec with CRUD paths and schema variants
2. [Add resources](#blueprint-add-api-resource) to the domain as needed
3. [Build](#blueprint-build) base specs with overlays and generate RPC endpoints from state machines
4. [Release](#blueprint-release) the build for each environment
5. [Validate](#blueprint-validate) a release
6. [Generate TypeScript clients](#blueprint-generate-ts-clients) and/or a [Postman collection](#blueprint-generate-postman-collection) from it

For the full domain authoring workflow — including state machines, annotations, overlays, and compositions — see the [New Domain Builder Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/getting-started/new-domain-builders.md).

### Adopting the Safety Net Contracts

1. Author an overlay file to customize the base contracts for your context — see the [Overlay Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/overlay-guide.md)
2. [Build](#blueprint-build) the base contracts with your overlay
3. [Release](#blueprint-release) the build for each environment
4. [Validate](#blueprint-validate) a release
5. [Generate TypeScript clients](#blueprint-generate-ts-clients) and/or a [Postman collection](#blueprint-generate-postman-collection) from it

## Commands

All commands are available as bin scripts. Run them via npm scripts in your `package.json` or directly with `npx`.

### `blueprint-scaffold-api`

Scaffolds a new OpenAPI spec with CRUD paths, standard schema variants (create/update/list response), and shared component `$ref`s pre-wired. Generates the full file structure for a new domain.

```bash
npx blueprint-scaffold-api \
  --name "permits" \
  --domain "permits" \
  --resource "Permit" \
  --out ./src/domains/permits
```

`--name` is the spec file name; `--domain` sets the `x-domain` field in the spec and defaults to `--name` if omitted.

### `blueprint-scaffold-project`

Starts a blueprint project, a contract set of your own or a package other projects use: its `blueprint.yaml`, a `package.json` whose `files` publishes it, and a `contracts/` folder. Refuses to overwrite a `blueprint.yaml` or `package.json` that's already there.

```bash
npx -p @codeforamerica/blueprint-cli blueprint-scaffold-project \
  --name @your-org/permits \
  --url https://your-org.example/permits/ \
  --out ./permits
```

- `--name`: the npm package name, which other projects install it by and validation names your checks' findings by. Use a scope your organization owns on npm.
- `--url`: only for a package other projects use. The URL prefix its files are known by, ending in `/`: another project's `$ref` names a file by this prefix plus its path under `contracts/`. It's an identifier, not an address, so it needn't be a live site, but use a domain your organization controls. Leave it out for a set no one else refers to.
- `--out`: where to write; the current folder by default.

`--help` explains each. See [Contract Packages](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/contract-packages.md#writing-a-package).

### `blueprint-add-api-resource`

Adds a new resource to an existing domain spec — generates the paths, schema variants, and operation IDs following Blueprint conventions.

```bash
npx blueprint-add-api-resource --name "permits" --resource "Inspection" --out ./src/domains/permits
```

### `blueprint-build`

Merges base OpenAPI specs with overlay files and generates RPC endpoint definitions from state machines. It's the same for every environment; release it for each with [`blueprint-release`](#blueprint-release). Installed packages' generators add their files, contracts under `generated/` and what they make for people, such as the explorer's site, under `dist/`.

```bash
npx blueprint-build \
  --spec=./blueprint.yaml \
  --overlay=./overlays \
  --out=./build
```

`--spec` is the set's `blueprint.yaml`, which names where its contracts are and holds its settings, such as the URL its events are from; the build brings in the contract packages its `package.json` lists. A set with neither packages nor settings can be given as its folder instead (`--spec=./src`).

Overlays let you customize base contracts without forking them — add fields, change descriptions, restrict visibility. See the [Overlay Guide](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/overlay-guide.md), and [Contract Sets](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/contract-sets.md) for what goes in `blueprint.yaml`.

To write only part of the set, name it with `--domain` or `--capability` (a document's `x-capability`). A domain comes with its own API and any it declares within it. Each is repeatable, and they add together:

```bash
npx blueprint-build --spec=./src --overlay=./overlays --capability=transcripts --out=./build
```

Everything built from the folder afterward — its releases, the explorer, the bundle, the mock server, clients — then covers only that part, with no flags of its own. The build chooses after applying overlays and generating endpoints, and the part stands on its own:

- **What the chosen documents reference** comes along: everything they `$ref`, and the state machines they extend.
- **The parts of platform they use** come along, since nothing references them: the events API when anything publishes or hears events or sets timers, the timers document when a state machine sets one, and the registries API when a registry is kept.
- **The contract of an API a chosen one calls or references** comes along, but not its behavior. A state machine step that calls another API's operation (`call: { operationId: createSuggestion }`), or a schema that `$ref`s one in another API's document, brings that API's OpenAPI document, with each operation marked `x-relationship: { type: external }`: the mock answers it only with an HTTP stub or by routing it, and the explorer shows it as external.
- **A scenario is kept** when every document it calls is kept, and not only as a called contract. It never brings in more.
- **A type whose resource was left out is external.** A transcript's `subjectType: interview` names intake's Interview; without intake, the build maps `interview` to `External` in the transcript's `discriminator.mapping`, so the folder validates.

A name no document declares is an error that lists the ones the set has.

### `blueprint-release`

Releases a build for each environment it's given: the build with that environment's config, as the Twelve-Factor App defines a release. It never builds again.

```bash
npx blueprint-release --spec=./build --out=./release --environment=./environments/production
```

An environment is a folder: its values in `.env`, each OpenAPI Overlay document in it an overlay, its `routing.yaml`, and any other file as config to carry, such as a tool's settings for it. It's named after the folder. `--environment` is repeatable. Or give one environment's files: `--env-variables`, with `--env-overlay`, `--routing` and `--config` for each; it's then named after its env file (`production.env` or `.env.production`; a plain `.env` takes its folder's name).

Each release goes in `--out`, in a folder of its environment's name, with the environment's config in `config/`: its routing, checked against the release, with each adapter it names bundled with what it imports, and its other config files. Whatever runs a release, such as the mock server, needs nothing outside it. See [Build and Release](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/architecture/build-and-release.md#7-release).

### `blueprint-dereference`

Writes a copy of a build or release with every `$ref` inlined, for a tool that can't follow a `$ref` into another file, as Redocly's `bundle --dereferenced` does. It reads the folder that's already written, so nothing is built again.

```bash
npx blueprint-dereference --spec=./build --out=./dereferenced
```

### `blueprint-validate`

Runs all validators against a built contracts directory in sequence:

1. **OpenAPI validation** — syntax correctness, design pattern conformance (required fields, list response shapes, shared error `$ref`s, foreign key annotations)
2. **Fragment `$ref` validation** — checks that all `$ref` pointers resolve
3. **State machine validation** — validates state machine definitions and cross-artifact consistency (emit types matching event catalog entries, guard references, actor roles)
4. **Annotation validation** — validates field annotation files against their referenced schemas and policy registry
5. **Rules validation** — validates rules contracts, including cycle detection, unreachable node detection, and CEL expression syntax

```bash
npx blueprint-validate --spec=./build
```

### `blueprint-generate-ts-clients`

Generates typed TypeScript clients from built OpenAPI specs using `@hey-api/openapi-ts`. Produces per-domain SDK modules with full type coverage.

```bash
npx blueprint-generate-ts-clients --spec=./build --out=./clients
```

The SDK sends requests with axios unless `--http-client=fetch` is given. The fetch client needs no dependency and takes a `fetch` of your own, which is how a page sends its calls to the in-page mock server.

### `blueprint-generate-postman-collection`

Generates a Postman collection from built specs for use in API testing and contract verification.

```bash
npx blueprint-generate-postman-collection --spec=./build --out=./postman
```

### `blueprint-export-schemas`

Exports component schemas from built OpenAPI specs as standalone JSON Schema files. Useful when downstream tooling — form renderers, validators, non-TypeScript clients — needs JSON Schema but not the full OpenAPI spec.

```bash
npx blueprint-export-schemas --spec=./build --out=./schemas
```

Output is organized by domain:

```
schemas/
  intake/
    Application.json
    HouseholdMember.json
    ...
```

The domain directory name is taken from `info.x-domain` in each spec, falling back to the filename slug (e.g. `intake` from `intake-openapi.yaml`).

### `blueprint-evaluate`

Evaluates a compiled rules graph (`*-graph.yaml`), the one `blueprint-build` builds for each ruleset, against inputs or against each example a rules examples file declares for that ruleset. Results are returned as JSON. It exits 1, naming each, when any fact comes back as an error.

```bash
npx blueprint-evaluate --spec=./build/domains/eligibility/eligibility-expeditedSnap-graph.yaml --input='{"household":{"monthlyGrossIncome":120}}'
npx blueprint-evaluate --spec=./build/domains/eligibility/eligibility-expeditedSnap-graph.yaml --examples=./build/domains/eligibility/eligibility-rules-examples.yaml
```

It doesn't compile rules: a rules file refers to schemas in other files, and a graph carries everything it needs.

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
resolves them against it. Inlining them would take the safety-net contracts
from 0.67 MB to 3.95 MB.

`--domain=<name>` bundles one domain and what it needs — the named domains plus
`platform` plus the transitive closure of their `$ref`s, so the result is
self-contained. A plain filter would produce a file that parses and then cannot
follow a ref at runtime.

```bash
npx blueprint-bundle-contracts --spec=./build --domain=intake --out=./intake.json
```

| | documents | size |
|---|---|---|
| every domain | 73 | 0.67 MB |
| `--domain=intake` | 25 | 0.42 MB |
| `--domain=scheduling` | 12 | 0.10 MB |

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/CHANGELOG.md) for release history.

## Documentation

See the [Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
