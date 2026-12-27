# @codeforamerica/blueprint-explorer

> A site of a Blueprint contract set's contracts — reference, state machine diagrams, event catalog, data dictionaries — and a portal for trying them in the browser

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-explorer.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-explorer)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-explorer.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

## What it is

The Explorer makes a website of a [contract set](../blueprint-core/docs/guides/contract-sets.md)'s contracts: their API reference, state machines, events, data dictionary, rules and docs. It's a [contract package](../blueprint-core/docs/guides/contract-packages.md) itself: a set that lists it in its `devDependencies` gets the site in every build. Its `blueprint-portal` command puts the site together with a release for each environment, so the contracts run in the page. [The Explorer](docs/concepts/explorer.md) says what's in it.

## Example

Give its settings under `packages` in the set's `blueprint.yaml`:

```yaml
# blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    brand:
      name: Orders
    menu:
      - autogenerate: home
      - autogenerate: domains
      - autogenerate: docs
```

Then every build has the site, in `dist/@codeforamerica/blueprint-explorer/`:

```bash
npx blueprint-build --spec=blueprint.yaml --out=build
```

## Documentation

- [The Explorer](docs/concepts/explorer.md): what's in the site, and which parts run the contracts in the page
- [Explorer Settings](docs/guides/explorer-settings.md): every setting of the site: its brand, home page and menu, what the menu hides, annotations, and a site's own pages and script
- [Explorer Portal](docs/guides/explorer-portal.md): `blueprint-portal`, environments and `portal.yaml`, sign-in, routing, the playground, and how a package offers demos
- The [Blueprint documentation](../blueprint-core/docs/getting-started/what-is-the-blueprint.md), for the framework as a whole

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/CHANGELOG.md) for release history.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
