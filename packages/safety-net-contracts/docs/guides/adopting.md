---
description: "Set up a repository that uses the Safety Net Contracts, changes them with overlays, and releases them for each environment."
---

# Adopting the Safety Net Contracts

This guide sets up a repository that uses the Safety Net Contracts as its base: it installs them as a package, changes them with [overlays](../../../blueprint-core/docs/guides/overlay-guide.md) (small files that say what to change, applied on top), and builds and releases them for each environment.

To use the framework with contracts of your own instead, in any domain, see [Building a New Domain](../../../blueprint-core/docs/getting-started/new-domain-builders.md).

## What each package provides

| Package | Description | Commands |
|---|---|---|
| `@codeforamerica/blueprint-safety-net-contracts` | The Safety Net Contracts: OpenAPI specs, state machines, overlays and annotations | — |
| `@codeforamerica/blueprint-cli` | Building, releasing, validating, and generating clients and other files | `blueprint-build`, `blueprint-release`, `blueprint-validate`, `blueprint-generate-ts-clients`, `blueprint-generate-postman-collection`, `blueprint-export-schemas` and [more](../../../blueprint-cli/README.md) |
| `@codeforamerica/blueprint-mock-server` | A mock API server for development | `blueprint-mock` |

## Initial setup

### 1. Create the repository

```bash
mkdir my-contracts
cd my-contracts
npm init -y
```

### 2. Install the packages

```bash
npm install --save-exact @codeforamerica/blueprint-safety-net-contracts
npm install @codeforamerica/blueprint-cli@^0.7.0 @codeforamerica/blueprint-mock-server
```

`--save-exact` pins the contracts to one version, so you choose when to take changes to them. See [Updating to a new version](#updating-to-a-new-version).

### 3. Create the folders

```
my-contracts/
  blueprint.yaml      # Where your own contracts are, and your settings
  src/                # Your own contracts, if any
  overlays/           # Your overlays, for every environment (organized however you like)
  environments/       # Each environment's values for the ${VAR}s, as NAME=value lines, in a file named for it
    dev-localhost.env # The mock server on this machine
    production.env
  build/              # The build (gitignored)
  release/            # Each environment's release, in a folder of its name (gitignored)
  package.json
```

Create the folders you need now; `overlays/` must exist before the first build, even while it's empty:

```bash
mkdir -p overlays environments
```

`npm install` listed the Safety Net Contracts in your `package.json`'s dependencies; that's how the build finds them. Your `blueprint.yaml` says where your own contracts are and holds your [settings](../../../blueprint-core/docs/guides/contract-sets.md#settings):

```yaml
# blueprint.yaml
sources: [src]
```

You don't need to create `src/` until you have contracts of your own: the build works without it.

An environment's file gives a value for each `${VAR}` in the contracts, such as each domain's address. The package doesn't include its env files, so copy `dev-localhost.env` from `packages/safety-net-contracts/environments/` in [this repository](https://github.com/codeforamerica/safety-net-blueprint), at the tag for the version you installed, `@codeforamerica/blueprint-safety-net-contracts@VERSION`: it points each domain at the mock server on `localhost:1080`. The copy on `main` can name domains your version doesn't have, or miss ones it does. For another environment, such as `production.env`, start from the same names. Releasing with a value missing stops with an error that lists every `${VAR}` without one.

Add `build/` and `release/` to `.gitignore`:

```
build/
release/
```

### 4. Add npm scripts

```json
{
  "scripts": {
    "build": "blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build",
    "release:local": "blueprint-release --spec=./build --out=./release --env-variables=./environments/dev-localhost.env",
    "release:prod": "blueprint-release --spec=./build --out=./release --env-variables=./environments/production.env",
    "validate": "blueprint-validate --spec=./release/dev-localhost",
    "mock:start": "blueprint-mock --spec=./release/dev-localhost",
    "verify": "npm run build && npm run release:local && npm run validate"
  }
}
```

The build is given your `blueprint.yaml`, and `--overlay` gives only your overlays. The package's own overlays, which add its roles and without which its contracts don't validate, are applied by the build itself, before yours. See [Contract Packages](../../../blueprint-core/docs/guides/contract-packages.md).

`npm run verify` reports `sort-without-x-sortable` warnings on intake's review views; they're expected.

A release is named for its env file, so `dev-localhost.env` is released into `release/dev-localhost/`. An environment can also have an overlay that changes how its callers sign in (`--env-overlay`), and a routing file saying where its calls go when something other than the mock answers some (`--routing`). Run `npx blueprint-release --help` for every flag.

## Calling the mock

`npm run mock:start` serves every domain at `http://localhost:1080`. Reading needs no caller. An action, such as claiming a task, needs to know who is calling: send the caller's id in `X-Caller-Id` and their roles in `X-Caller-Roles` (see the mock server's [caller context](../../../blueprint-mock-server/docs/mock-server.md#caller-context)). With the package's example data:

```bash
curl http://localhost:1080/workflow/tasks/00000009-0000-4000-8000-000000000001

curl -X POST http://localhost:1080/workflow/tasks/00000009-0000-4000-8000-000000000001/claim \
  -H "X-Caller-Id: 00000002-0000-4000-8000-000000000001" \
  -H "X-Caller-Roles: case_worker"
```

A caller without a role the action allows is refused with `403`.

## Overlay authoring

Overlays change the Safety Net Contracts without editing them. See the [Overlay Guide](../../../blueprint-core/docs/guides/overlay-guide.md) for overlay syntax, action types, target path expressions, and [naming what an overlay changes](../../../blueprint-core/docs/guides/overlay-guide.md#naming-what-an-overlay-changes). Settings for the whole set are in your `blueprint.yaml`; see [Settings](../../../blueprint-core/docs/guides/contract-sets.md#settings).

The package's own overlays, in its `src/overlays/`, are a working example.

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
      # Fails if a ${VAR} has no value. A deploy step takes
      # release/production.
      - name: Release for production
        run: npm run release:prod

      # Start the mock server and run your own tests against it, from a
      # "test" script you add to package.json
      - name: Integration tests
        run: |
          npm run mock:start &
          sleep 3
          npm test
```

The mock runs the local release, for `dev-localhost`, whose env file gives the mock server's addresses on your machine; production's release takes production's env file, and its overlay and routing if it has them. A value CI sets overrides the env file's for a name the file declares. Secrets, such as the credentials an adapter uses for an outside service, never go in any of them: the adapter holds them in its own deployment. See [Release](../../../blueprint-core/docs/concepts/build-and-release.md#7-release).

## The Explorer

The Explorer makes visual and reference documentation of your contracts: an API reference with what each action does and the events it sends, data dictionaries, rules, and more. It's a contract package: list it in your `devDependencies`, and every build has its site:

```bash
npm install --save-dev @codeforamerica/blueprint-explorer@^0.4.0
npm run build    # the site is in build/dist/@codeforamerica/blueprint-explorer/
```

Give it settings under `packages` in your `blueprint.yaml`, keyed by the package's name:

```yaml
# blueprint.yaml
sources: [src]
packages:
  '@codeforamerica/blueprint-explorer':
    name: My State Benefits
```

To try the contracts in the browser too, put the site together with your releases into a portal, with a script such as:

```json
"portal": "blueprint-portal --build=./build --release=./release/dev-localhost --out=./portal"
```

```bash
npm run release:local && npm run portal
```

Either is a set of static HTML files that can be published alongside your contracts. See the Explorer's [settings](../../../blueprint-explorer/docs/guides/explorer-settings.md) and [portal](../../../blueprint-explorer/docs/guides/explorer-portal.md) guides for its settings and environments.

## Updating to a new version

When a new version of `@codeforamerica/blueprint-safety-net-contracts` is released:

1. **Review the [changelog](../../CHANGELOG.md)** for breaking changes to schemas or file structure.
2. **Update the dependency**: `npm install --save-exact @codeforamerica/blueprint-safety-net-contracts@VERSION`.
3. **Build**: `npm run build`. An overlay action whose target no longer exists in any file stops the build, naming the action.
4. **Fix those overlay targets**: update each target path to match the new structure.
5. **Validate**: `npm run verify` releases the build locally and confirms the release is valid.
6. **Run tests**: check that your integration tests still pass.

## Security considerations

- **Never put a secret in a contract**: not in an overlay, and not in an env file. Everything released is published: the Explorer shows it, and clients are generated from it. A secret belongs to the running service's own configuration.
- **Keep `build/` and `release/` out of version control**: they're generated output.
- **Set deployment-specific values in CI** (an API's address, an identity provider's address) with CI variables, which override the env file's values for the names it declares.
- **Review overlay changes**: overlays can change sign-in, security schemes and other parts of the contracts. Treat overlay changes with the same scrutiny as code changes.

## Contributing back

Some changes may help everyone who uses the contracts. Consider proposing a change to the Safety Net Contracts themselves when:

- A field is needed everywhere but missing from the base schema
- A pattern you've implemented with an overlay would be cleaner as a change to the base schema
- You've found a bug or inconsistency in the contracts

To contribute:

1. Open an issue in [this repository](https://github.com/codeforamerica/safety-net-blueprint) describing the proposed change and why it helps other adopters.
2. If it's approved, open a pull request in this repository changing `packages/safety-net-contracts`.
3. Once it's released, remove the corresponding overlay action: the change is now in the base.
