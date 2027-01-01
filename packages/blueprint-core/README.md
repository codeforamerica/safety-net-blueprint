# @codeforamerica/blueprint-core

> The library under the blueprint's tools: finds, builds, checks and releases contracts

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-core.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-core)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-core.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## What It Does

`blueprint-core` is the library under the blueprint's tools: it finds, builds, validates and releases a [contract set](docs/guides/contract-sets.md), and holds the framework's own schemas and contracts. `blueprint-cli` and `blueprint-mock-server` are built on it. Most people use those rather than importing `blueprint-core` directly.

## Usage

To build, check or read a contract set from your own code, see the [JavaScript API](docs/guides/javascript-api.md) guide:

```js
import { discover, load, build } from '@codeforamerica/blueprint-core';

const built = build(discover('./blueprint.yaml').map(load));
```

What validation checks, and every rule it reports, is in [Validation](docs/concepts/validation.md).

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/CHANGELOG.md) for release history.

## Documentation

- [Getting started](docs/getting-started/README.md): what the blueprint is, a glossary, and a walkthrough from an empty folder to a domain you can try.
- [Concepts](docs/concepts/README.md): how the blueprint works and why.
- [Guides](docs/guides/README.md): how to do one task, such as setting up a contract set or writing an overlay.
- [Conventions](docs/conventions/README.md): the rules for writing contracts.
- [Patterns](docs/patterns/README.md): ways to design the parts contracts describe.
- [Decisions](docs/decisions): the design decisions behind the framework, and why.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
