# Setup Guide

> **Status: Draft**

This guide covers two adoption paths:

- **Safety Net Contracts** — install the safety net contracts package as your base and customize with overlays. This is the most common path for states and counties adopting the safety net blueprint.
- **Framework only** — bring your own OpenAPI specs and use `blueprint-cli` and `blueprint-mock-server` directly. This is the path for teams building contract-driven systems in other domains (healthcare, housing, child welfare) who want the tooling without the safety net baseline.

The steps below cover the Safety Net Contracts path. See [Using the framework with your own contracts](#using-the-framework-with-your-own-contracts) for the framework-only path.

## What each package provides

| Package | Description | CLIs |
|---|---|---|
| `@codeforamerica/blueprint-safety-net-contracts` | Base OpenAPI specs, state machines, overlays, and annotations | — |
| `@codeforamerica/blueprint-cli` | Overlay resolution, release, validation, and artifact generation | `blueprint-build`, `blueprint-release`, `blueprint-validate`, `blueprint-generate-ts-clients`, `blueprint-generate-postman-collection`, `blueprint-export-schemas` |
| `@codeforamerica/blueprint-mock-server` | Mock API server for development | `blueprint-mock` |

Install these packages as dependencies and point the CLIs at your build and its releases.

## Initial setup

### 1. Create the repository

```bash
mkdir <your-repo>
cd <your-repo>
npm init -y
```

### 2. Install dependencies

```bash
npm install @codeforamerica/blueprint-safety-net-contracts @codeforamerica/blueprint-cli @codeforamerica/blueprint-mock-server
```

### 3. Create directory structure

```
<your-repo>/
  blueprint.yaml      # Where your own contracts are, and your settings
  src/                # Your own contracts, if any
  overlays/           # Your overlays, for every environment (organized however you like)
  environments/       # Each environment's release settings
    production.yaml   # How its callers sign in, where that differs from the build
    production.env    # Its values for the ${VAR}s, as NAME=value lines
  build/              # The build (gitignored)
  released/           # Each environment's release (gitignored)
  package.json
```

`npm install` in step 2 listed the safety net contracts in your `package.json`'s dependencies; that's how the build finds them. Your `blueprint.yaml` says where your own contracts are and holds your [settings](contract-sets.md#settings):

```yaml
# blueprint.yaml
sources: [src]
```

Add `build/` and `released/` to `.gitignore`:

```
build/
released/
```

### 4. Add npm scripts

```json
{
  "scripts": {
    "build": "blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build",
    "release:local": "blueprint-release --spec=./build --env-variables=./environments/dev-localhost.env --out=./released/dev-localhost",
    "release:prod": "blueprint-release --spec=./build --env-overlay=./environments/production.yaml --env-variables=./environments/production.env --out=./released/production",
    "validate": "blueprint-validate --spec=./released/dev-localhost",
    "mock:start": "blueprint-mock --spec=./released/dev-localhost",
    "explorer": "blueprint-build-explorer --spec=./build --out=./explorer",
    "verify": "npm run build && npm run release:local && npm run validate"
  }
}
```

The build is given your `blueprint.yaml`, and `--overlay` gives only your overlays. The package's own overlays — they add its roles, and its contracts don't validate without them — are applied by the build itself, before yours. See [Contract Packages](contract-packages.md).

### 5. Pin the base specs version

Use an exact version in `package.json` to control when you pick up base spec changes:

```json
{
  "dependencies": {
    "@codeforamerica/blueprint-safety-net-contracts": "1.2.0"
  }
}
```

## Using the framework with your own contracts

`blueprint-cli` and `blueprint-mock-server` are domain-agnostic — they have no knowledge of safety net schemas or domain structure. If you're building a contract-driven system in a different domain (healthcare, housing, child welfare), you can use the framework packages directly without the safety net contracts as a base.

See [Building a New Domain](../getting-started/new-domain-builders.md) for a full walkthrough: scaffolding a spec, validating it, running the mock server, and generating clients.

## Overlay authoring

Overlays modify the base specs without forking them. See the [Overlay Guide](overlay-guide.md) for overlay syntax, action types, target path expressions, and [naming what an overlay changes](overlay-guide.md#naming-what-an-overlay-changes). Settings for the whole set are in your `blueprint.yaml`; see [Settings](contract-sets.md#settings).

The safety-net overlays in the base repo (`packages/safety-net-contracts/src/overlays/`) show a working example.

## CI pipeline

A typical CI pipeline builds the contracts, releases them, validates, and generates artifacts:

```yaml
# Example GitHub Actions workflow
name: Build and Validate

on: [push, pull_request]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - run: npm ci

      # Build once, then release the build for each environment
      - name: Build, release locally and validate
        run: npm run verify
      # Fails if production's overlay changes more than how callers sign in,
      # or a ${VAR} has no value. A deploy step takes released/production.
      - name: Release for production
        run: npm run release:prod

      # Start mock server and run tests
      - name: Integration tests
        run: |
          npm run mock:start &
          sleep 3
          npm test
```

The mock runs the local release, for `dev-localhost`, whose env file gives the mock server's addresses on your machine; production's release takes its overlay and its env file. A value CI sets overrides the env file's for a name the file declares. Secrets, such as the credentials an adapter uses for an outside service, never go in any of them: the adapter holds them in its own deployment. See [Release](../architecture/build-and-release.md#7-release).

## Building the Explorer

The Explorer generates visual and reference documentation from your build — state machine docs, event catalog, API reference, data dictionaries, and more. Run it after building:

```bash
npx blueprint-build-explorer --spec=./build --out=./explorer
```

- `--spec` — path to your build (output of `npm run build`).
- `--out` — the folder the site is written to.

Build one section with `--only`:

```bash
npx blueprint-build-explorer --only=api-reference --spec=./build --out=./explorer
npx blueprint-build-explorer --only=state-machine-docs --spec=./build --out=./explorer
npx blueprint-build-explorer --only=event-catalog --spec=./build --out=./explorer
```

The output is a set of static HTML files that can be published as a documentation site alongside your contracts.

## Updating base specs

When a new version of `@codeforamerica/blueprint-safety-net-contracts` is released:

1. **Review the changelog** for breaking changes to schemas or file structure
2. **Update the dependency**: `npm install @codeforamerica/blueprint-safety-net-contracts@<new-version>`
3. **Build**: `npm run build` — overlay actions that target paths that no longer exist will produce warnings
4. **Fix stale overlay targets**: update JSONPath expressions to match the new schema structure
5. **Validate**: `npm run validate` — confirm the local release is valid
6. **Run tests**: verify your integration tests still pass

Pinning to exact versions (not ranges) gives you control over when to adopt changes.

## Security considerations

- **Never put a secret in a contract** — not in an overlay, and not in an env file. Everything released is published: the explorer shows it, and clients are generated from it. A secret belongs to the running service's own configuration.
- **Keep `build/` and `released/` out of version control** — they're generated output
- **Set deployment-specific values in CI** (an API's address, an identity provider's address) with CI variables, which override the env file's values for the names it declares
- **Review overlay changes** — overlays can modify auth schemas, security schemes, and server URLs. Treat overlay changes with the same scrutiny as code changes.

## Contributing back

Some customizations may benefit all adopters. Consider proposing changes to the base specs when:

- A field is universally needed but missing from the base schema
- A pattern you've implemented via overlay would be cleaner as a base schema change
- You've identified a bug or inconsistency in the base specs

To contribute:

1. Open an issue describing the proposed change and why it benefits multiple adopters
2. If approved, submit a PR against the base `@codeforamerica/blueprint-safety-net-contracts` repo
3. Once merged, remove the corresponding overlay action — the change is now in the base
