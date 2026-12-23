---
description: "How contracts go from source files to a validated release and the artifacts made from it, with blueprint-cli's commands."
---

# Contracts Build and Validation Pipeline

This page follows a [contract set](../../blueprint-core/docs/guides/contract-sets.md) from the files you write to what's made from them, with `@codeforamerica/blueprint-cli`'s commands: the build, the release, validation, and the artifacts generated from a release. What the build and release do inside is in [Build and Release](../../blueprint-core/docs/concepts/build-and-release.md).

## Pipeline

```
blueprint.yaml, contracts/, overlays/
        │
        ▼
┌──────────────────────────────┐
│  1. Build                     │  blueprint-build
│     overlays applied, what    │  validates the set
│     the contracts imply added │
└─────────────┬────────────────┘
              │  build/
┌─────────────▼────────────────┐
│  2. Release                   │  blueprint-release
│     one per environment:      │  validates each release
│     sign-in, ${VAR} values    │
└─────────────┬────────────────┘
              │  release/ENVIRONMENT/
┌─────────────▼────────────────┐
│  3. Artifacts                 │  blueprint-generate-ts-clients
│     clients, Postman,         │  blueprint-generate-postman-collection
│     JSON Schema, bundle,      │  blueprint-export-schemas
│     dereferenced copy         │  blueprint-bundle-contracts
│                               │  blueprint-dereference
└──────────────────────────────┘
```

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
npx blueprint-generate-ts-clients --spec=./release/local --out=./src/api
npx blueprint-generate-postman-collection --spec=./release/local --out=./postman-collection.json
```

Validation runs on what the build and release write rather than on the files you wrote, because that's what's used: an overlay can remove a required response or add a list endpoint without paging, and only the result shows it.

## Pipeline stages

### Stage 1: Build

`blueprint-build` puts the set together: your contracts, the framework's, and those of the [contract packages](../../blueprint-core/docs/guides/contract-packages.md) it uses, with the [overlays](../../blueprint-core/docs/guides/overlay-guide.md) applied, and the documents the contracts imply generated, such as a request for each state machine action and each domain's events. It's the same for every environment. An overlay action whose target matches nothing stops the build, listing every such action. A contract that doesn't match its schema stops it before anything is written; any other error is reported with the build written, and the command exits 1. See [Build and Release](../../blueprint-core/docs/concepts/build-and-release.md).

### Stage 2: Release

`blueprint-release` releases the build for each environment: that environment's sign-in, and the values of every `${VAR}`, such as each API's address. It validates each release, and writes nothing for an environment whose release has an error. The mock server and the other tools take a release. See [Release](../../blueprint-core/docs/concepts/build-and-release.md#7-release).

### Validation

The build and the release each validate, and `blueprint-validate` checks a build or release on its own. All three run one pass of `blueprint-core`'s validator over the whole set, because several checks read across documents: a state machine's events have to match the event documents that declare them, and neither file can answer that alone. See [Decision 3](decisions/contracts-pipeline-0003-one-validation-pass.md), and [Validation](validation.md) for the main checks.

### Stage 3: Artifacts

Made from a release:

- **TypeScript clients**, with `blueprint-generate-ts-clients`: see [API Clients](api-clients.md). The generator inlines each document's `$ref`s before passing it to `@hey-api/openapi-ts`, which otherwise generates the wrong Zod types for some schemas; the release on disk keeps its `$ref`s.
- **A Postman collection**, with `blueprint-generate-postman-collection`, for testing an API against the contracts: see [CI/CD for Backend](ci-cd-backend.md).
- **JSON Schema files**, with `blueprint-export-schemas`, for tools that need JSON Schema rather than OpenAPI.
- **One JSON file of the whole set**, with `blueprint-bundle-contracts`, for the mock server to boot from in a browser.
- **A copy with every `$ref` inlined**, with `blueprint-dereference`, for a tool that can't follow a `$ref` into another file.

## Toolchain

| Tool | Package | Stage | Purpose |
|---|---|---|---|
| Build | `blueprint-core` | 1 | Applies overlays, generates what the contracts imply, and resolves relationships |
| Release | `blueprint-core` | 2 | Adds each API's sign-in requirement and fills in `${VAR}`s |
| Contract validator | `blueprint-core` | 1, 2 | Checks every contract, across files, in one pass |
| JSON Schema validator | `ajv` + `ajv-formats` | 1, 2 | Checks contracts and examples against their schemas |
| $ref resolver | `@apidevtools/json-schema-ref-parser` | 3 | Inlines `$ref`s when bundling a document for client generation |
| TypeScript client generator | `@hey-api/openapi-ts` | 3 | Generates typed API clients from the release |

Validation resolves `$ref`s against the loaded set rather than reading files on disk, so a reference to a document the set doesn't contain is reported rather than looked for.

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [OpenAPI linter](decisions/contracts-pipeline-0001-openapi-linter.md) | Redocly CLI over Spectral. Replaced by Decision 3. |
| 2 | [Three validation layers](decisions/contracts-pipeline-0002-three-validation-layers.md) | Syntax, lint, and pattern checks use separate tools. Replaced by Decision 3. |
| 3 | [One validation pass](decisions/contracts-pipeline-0003-one-validation-pass.md) | Every check runs in one pass over the loaded set, in blueprint-core's validate(); the lint rules are pattern checks. |

## References

- [Build and Release](../../blueprint-core/docs/concepts/build-and-release.md) — what the build and release do
- [Validation Guide](validation.md) — every check, and how to fix what it reports
- [CI/CD for Backend](ci-cd-backend.md) — running the pipeline in CI
- [AJV documentation](https://ajv.js.org/) — JSON Schema validator
