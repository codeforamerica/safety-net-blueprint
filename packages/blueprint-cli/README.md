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

1. [Scaffold](docs/commands.md#blueprint-scaffold) a project, then a domain with its first resource, more resources and state machines as needed
2. [Build](docs/commands.md#blueprint-build) the [contract set](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-sets.md), with its overlays, adding a request for each state machine action
3. [Release](docs/commands.md#blueprint-release) the build for each environment
4. [Validate](docs/commands.md#blueprint-validate) a release
5. [Generate TypeScript clients](docs/commands.md#blueprint-generate-ts-clients) and/or a [Postman collection](docs/commands.md#blueprint-generate-postman-collection) from it

For the full domain authoring workflow — including state machines, annotations, overlays, and compositions — see [Getting Started: Building a New Domain](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/getting-started/new-domain-builders.md).

### Using domains from a contract package

A contract package holds domains for other projects to use. Install it, list it in your set, and change its contracts with overlays: see [Contract Packages](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/guides/contract-packages.md). For the safety-net contracts, an example set of domains for government benefits, see [its README](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/safety-net-contracts/README.md).

## Commands

Each command is installed as a bin script; run it with `npx` or from your `package.json` scripts. [Commands](docs/commands.md) describes each one and its options.

- [`blueprint-scaffold`](docs/commands.md#blueprint-scaffold)
- [`blueprint-build`](docs/commands.md#blueprint-build)
- [`blueprint-release`](docs/commands.md#blueprint-release)
- [`blueprint-dereference`](docs/commands.md#blueprint-dereference)
- [`blueprint-validate`](docs/commands.md#blueprint-validate)
- [`blueprint-generate-ts-clients`](docs/commands.md#blueprint-generate-ts-clients)
- [`blueprint-generate-postman-collection`](docs/commands.md#blueprint-generate-postman-collection)
- [`blueprint-export-schemas`](docs/commands.md#blueprint-export-schemas)
- [`blueprint-evaluate`](docs/commands.md#blueprint-evaluate)
- [`blueprint-bundle-contracts`](docs/commands.md#blueprint-bundle-contracts)

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-cli/CHANGELOG.md) for release history.

## Documentation

The [docs](docs/) folder has the [command reference](docs/commands.md) and guides to [validation](docs/validation.md), [API clients](docs/api-clients.md) and [CI](docs/ci-cd-backend.md). The framework's guides are in [blueprint-core's docs](https://github.com/codeforamerica/safety-net-blueprint/tree/main/packages/blueprint-core/docs).

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
