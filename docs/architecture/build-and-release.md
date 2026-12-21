# Build and Release

The build pipeline transforms base OpenAPI specifications and state-specific overlay files into fully built output artifacts. It is the central mechanism by which the blueprint becomes customizable for individual state deployments.

> This document covers Stage 1 of the contracts build pipeline. For the full pipeline (build, validation, and artifact generation), see [Contracts Build and Validation Pipeline](contracts-pipeline.md).

## Overview

```
contract set (--spec=blueprint.yaml)   overlay directory (--overlay)
  blueprint.yaml   ← sources, URL,       modifications.yaml
                     settings
  package.json     ← packages it uses
  domains/*/                             (any structure)
    *-openapi.yaml                       │
    *-state-machine.yaml                 │
    *-compositions.yaml                  │
        │                                │
        ▼                                │
  Discover: the set's files, the         │
  framework's, and each contract         │
  package's (see section 2)              │
        │                                │
        └────────────────────────────────┤
                                         ▼
                              Apply overlays (section 1)
                                         │
                    ┌────────────────────┘
                    ▼
           Generation (section 4)
           (RPC + composition endpoints, rules APIs,
            events AsyncAPI)
           from the overlaid *-state-machine.yaml,
           *-compositions.yaml and *-rules.yaml
                    │
                    ▼
           Enum injection, emit types
                    │
                    ▼
           Relationship resolution and the example
           transform (sections 5 and 6)
                    │
                    ▼
           Rules graphs (section 4)
                    │
                    ▼
           JSON Schema validation (section 3)
                    │
                    ▼
           URL rewriting (section 2)
                    │
                    ▼
              --out directory (packages/generated/build/)
                domains/*/
                  *-openapi.yaml        (merged spec, URLs rewritten)
                  *-openapi-examples.yaml  (transformed)
                  *-state-machine.yaml  (copied)
                  *-sla-types.yaml      (copied)
                  *-metrics.yaml        (copied)
                *.arazzo.yaml           (copied — scenarios, wherever they sit)
                packages/
                  @codeforamerica/blueprint-core/  (the framework's contracts)
                    components/
                    domains/
                    schemas/
                  NAME/                 (each contract package the set uses)
                generated/NAME/         (contracts packages' generators add)
                dist/NAME/              (what generators make for people)
                blueprint.yaml          (the set's, and each package's in its folder)
                .blueprint/
                  manifest.yaml         (marks the folder as built)
```

## Pipeline Stages

### 1. Apply Overlays

If `--overlay` is specified, `blueprint-build` applies all overlay files in the given directory to the base specs. Overlays can target any YAML file in the spec directory — including `*-openapi.yaml`, `*-state-machine.yaml`, and `*-compositions.yaml` files.

The overlay resolver (`packages/blueprint-core/src/overlay/overlay-resolver.js`) applies each overlay's actions; see [Overlay Actions](../guides/overlay-guide.md#overlay-actions) for what they are.

The overlay path is specified via the `--overlay` flag to `blueprint-build`. It can be a single file or a directory. When given a directory, the resolver walks it recursively and discovers all `.yaml` files with `overlay: 1.0.0` at the top level, applying them in alphabetical order. `--overlay` can be given more than once, and the paths are applied in the order given. They come after the overlays of the contract packages the set uses, which the build applies itself, without being given: the overlay files in each package's sources, each package's after those of the packages it uses. This is how Kustomize applies a base's own patches before those of the overlay that uses it.

Settings that apply to the whole set, such as `relationships.style` and `events.source`, are in the set's `blueprint.yaml`, not in an overlay: they change no document. See [Settings](../guides/contract-sets.md#settings) for the full reference. An overlay that still has the `config:` block they were once in stops the build, with the lines to move. Build a set that has settings from its `blueprint.yaml`: one given as a folder whose `blueprint.yaml` makes settings is refused, since they'd be left out. A value the schema allows but nothing implements yet, such as `casing: snake_case`, stops the build, naming the value that works.

**File type identification:** Throughout the pipeline, asset types are identified from spec content rather than filename patterns. Each spec type declares its type explicitly:

| Field | Value | Asset type |
|-------|-------|-----------|
| `$schema` | ends with `state-machine-schema.yaml` | State machine |
| `$schema` | ends with `sla-types-schema.yaml` | SLA types |
| `$schema` | ends with `compositions-schema.yaml` | Compositions |
| `$schema` | ends with `metrics-schema.yaml` | Metrics |
| `$schema` | ends with `rules-schema.yaml` | Rules |
| `openapi` | any string | OpenAPI spec |
| `asyncapi` | any string | AsyncAPI spec |
| `overlay` | `'1.0.0'` | Overlay file |

Filename patterns are only used in two places where no parsed spec is available: the startup quick-check that decides whether generators will run (avoids loading YAML for a no-op pipeline), and extracting a domain name for composition file → OpenAPI file matching.

### 2. The Framework and Contract Packages

A contract set's files aren't only its own. The build starts with `discover`, which finds:

- **The set's own files.** A set that uses contract packages is given as its `blueprint.yaml` (`--spec=path/to/blueprint.yaml`), and its files are those in the folders it lists as `sources` (the whole folder when it has none). A set given as a folder is that folder's files, and uses no packages, even when the folder is inside one.
- **The framework's contracts**, from the `blueprint-core` the build runs with (`blueprint-core/base-contracts/`). They're shared schemas, components and the platform domain, always kept. A context with business meaning, such as transcription, is a package of its own, which comes along when the set depends on it.
- **Each contract package the set uses,** when it's given as its `blueprint.yaml`. A contract package is an npm package with a `blueprint.yaml` at its root. The set uses one by listing it as a dependency in the `package.json` beside its `blueprint.yaml`, and a package that depends on another brings that one too.

Each file is known by a URL, as [Naming files by URL](../guides/contract-packages.md#naming-files-by-url) explains; the framework's prefix is `https://contracts.codeforamerica.org/core/`. A `$ref` to a URL that no file in the set or its packages has, and that no schema declares as its `$id`, is a validation error: the package isn't installed, or the set was given as a folder instead of its `blueprint.yaml`.

The build stops, naming what's wrong, when:

- a package the set uses gives no `url`;
- two packages use the same URL prefix, or one's is inside another's, since a URL under it could then mean a file in either;
- one package has two files at the same URL;
- one package is installed twice, naming where each copy is;
- a package the set uses makes settings, which only the set's own `blueprint.yaml` makes.

Validation also reports two files with the same URL, such as two schemas declaring one `$id` (`duplicate-url`), a scenario source that names no document in the set (`unknown-source`), and, in a context that spans packages, two files that define the same route, resource name, event type, or operation id within one API, naming both.

```yaml
# In source spec (intake-openapi.yaml)
parameters:
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/LimitParam"
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/OffsetParam"
```

The build writes each package's files under `packages/`, in a folder named for the package (`packages/@codeforamerica/blueprint-core/` for the framework), and rewrites every `$ref`, and every scenario source's `url`, that names a file by its URL into a relative path:

```yaml
# In build output (packages/generated/build/domains/intake/intake-openapi.yaml)
parameters:
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/LimitParam
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/OffsetParam
```

The relative path depends on where the file is in the output, so files at different depths get different prefixes.

It also writes `.blueprint/manifest.yaml`, as Vite writes `.vite/manifest.json`. It lists each package's folder in the build, the set's own included at `.`, with its npm name and the URL prefix its `blueprint.yaml` gives, if any, and, when its `package.json` names a `repository`, that repository, the package's source folders, and the files in its folder the build made, such as a ruleset's graph. It also names a digest of the build's contracts, the folder of what generators made for people, and how the build names events:

```yaml
# Written by blueprint-build. Don't edit.
build: sha256:ce4ff00c…         # a digest of the build's contracts
events:
  source: https://dss.ca.gov/   # the set's events.source; left out when it sets none
dist: dist                      # what generators made for people, never contracts
packages:
  - name: '@codeforamerica/blueprint-safety-net-contracts'
    url: https://contracts.codeforamerica.org/safety-net/
    folder: .
    repository:                 # from its package.json, as a browser opens it
      url: https://github.com/codeforamerica/safety-net-blueprint
      directory: packages/safety-net-contracts
    sources: [src]              # from its blueprint.yaml
    generated:                  # what the build made in its folder, in no repository
      - domains/intake/intake-events-asyncapi.yaml
  - name: '@codeforamerica/blueprint-core'
    url: https://contracts.codeforamerica.org/core/
    folder: packages/@codeforamerica/blueprint-core
    repository:
      url: https://github.com/codeforamerica/safety-net-blueprint
      directory: packages/blueprint-core
    sources: [base-contracts]
```

The manifest does seven things:

- **It marks the folder as built,** so `discover` on a build, as `blueprint-release` and the mock run, reads only the build's files and doesn't add the framework a second time. A folder that holds the framework's files but no manifest is refused, since its files would be counted twice.
- **It gives each built file back its URL,** so an overlay at release still names a framework file by its URL.
- **It gives each built file back the package it came from,** which a build's folder has no `package.json` to say, so release can run a package's generators, the set's own included.
- **It gives each built file back where it is in its package's repository:** the package's `directory`, its source folder and its path there, so the explorer can link to it. A package with several source folders gives its files the package's folder, since the build doesn't say which folder holds each. What the build made, listed as `generated`, and what generators added are in no repository, and have none.
- **It tells the mock where the system's events are from,** so the events the mock sends, a record's created, updated and deleted among them, carry the set's `source`.
- **It names the folders that hold no contracts:** `dist`, what generators made for people, and in a release, `config`, the environment's config. `discover` leaves them out, so even a `.yaml` there is never read as a contract.
- **It names the build by a digest of its contracts,** a SHA-256 of each contract at its place in the set, as a container image is named by a digest of its content. The same contracts give the same digest wherever they're built. Each release keeps it, so a tool given several releases, such as `blueprint-portal`, can tell they're of one build.

`blueprint-release` writes it into each release, with the environment's name, and `blueprint-bundle-contracts` carries it into the artifact.

This follows the JSON Schema and OpenAPI practice of naming a document by a URL that identifies it, its `$id`, rather than by where it sits. Nothing is fetched from these URLs.

### 3. JSON Schema Validation

After all overlays, RPC endpoints, composition endpoints, enum source injections,
and emitted events' full types are applied, the pipeline validates all in-memory
YAML files that declare a `$schema` field against their referenced schemas.

**Why here and not earlier or later:**

- **After overlays** — schemas like `annotations-schema.yaml` reference `RoleType`
  and `Domain` from the framework's `defs/enums.yaml`. Those enums are minimal
  in the base package; states extend them via overlay (e.g. adding `case_worker`,
  `applicant` to `RoleType`). Validating before overlays would reject every
  safety-net file that uses an extended value. Running here, the in-memory specs
  already contain the overlay-extended enums.
- **Before URL rewriting** — cross-schema `$ref`s still name files by their
  `https://contracts.codeforamerica.org/...` URLs at this point. AJV resolves
  these by URI lookup in its internal registry. After URL rewriting, refs
  become relative file paths that AJV cannot resolve via the registry.

**Schema loading order:**

In-memory specs are loaded into AJV first so overlay-extended schemas win. Then
the schemas blueprint-core ships, its contract schemas (`state-machine-schema.yaml`,
`annotations-schema.yaml`, etc.) and its definitions, are loaded, skipping any `$id`
already registered. This ensures the framework's `defs/enums.yaml` always uses the
overlay-extended version.

**Files validated:**

Any YAML file whose `$schema` names a schema by its URL is validated against it,
other than a JSON Schema naming its dialect. This includes state machines,
annotations, registries, config files, and contracts of a package's own type.
A `$schema` naming a schema by file name alone, or by its URL from before the
framework's schemas were its own files, is an error giving the URL to use. OpenAPI specs are validated separately by the OpenAPI validator after the build.

**Implementation:** core's `validate(docs)` runs it, through `validateSchemas` in
`packages/blueprint-core/src/validator/json-schema-validator.js`, which works on
documents in memory. `blueprint-build` calls `validate` on the built documents
before writing them, and a document that fails its schema stops the write.

### 4. OpenAPI Generation

After overlays have been applied, `blueprint-build` generates OpenAPI paths and schemas from two source types, and two documents of its own:

**RPC endpoints** — `blueprint-build` reads all `*-state-machine.yaml` files and generates RPC transition endpoints for each one (e.g. `POST /tasks/{id}/claim`), derived from the state machine's action definitions.

**Composition endpoints and schemas** — `blueprint-build` reads all `*-compositions.yaml` files and generates composite view endpoints (e.g. `GET /applications/{id}/review`), state endpoints (e.g. `PATCH /applications/{id}/review-progress/{section}`), and the corresponding request/response schemas. If the composition sets `parentLink: true`, it also adds `_links.<compositionId>` to the parent resource's response schema. See [Resource Composition](cross-cutting/resource-composition.md) for the full config reference.

**Rules APIs** — beside each rules file, an OpenAPI document of its evaluate endpoints (`intake-rules-openapi.yaml` beside `intake-rules.yaml`).

**Events AsyncAPI** — beside each OpenAPI document, `<name>-events-asyncapi.yaml`: every event its resources send — created, updated and deleted, and each attached state machine's `emits:` — with the shape of each event's data. A hand-written AsyncAPI document holds only events not yet backed by a resource.

**Rules graphs** — beside each rules file, one compiled graph per ruleset (`intake-interviewFlags-graph.yaml`), which the rules engine evaluates. They're compiled from the rules as overlays left them, after choosing, and validated against `graph-schema.yaml` like any contract.

**Each API's address** — where an API is deployed differs by environment, so a contract doesn't say: the build gives every OpenAPI document one server, a placeholder its environment's env file fills in at release. It's named for the API's context, upper-cased, with dashes as underscores and `_URL` after, as Kubernetes names a service's variables after the service: every document in `intake` is at `${INTAKE_URL}`, since a domain's documents are one API, and communication's at `${COMMUNICATION_URL}`. An adapter's operations are answered by a service of their own, so they're at their API's adapter address: the domain's, `${ELIGIBILITY_ADAPTER_URL}`, or for an API declared within it (`info.x-api`), the domain's and the API's, `${COMMUNICATION_TRANSCRIPTION_SESSIONS_ADAPTER_URL}`. Servers a contract declares are replaced, with a warning. Until release, the address is still the placeholder, so the API's path isn't known: the route check compares only APIs that share a placeholder, which share an address in every release.

```yaml
# The build's intake-openapi.yaml
servers:
  - url: ${INTAKE_URL}
```

Generation runs after overlays, so a state's changes to state machines, compositions and rulesets are reflected in everything generated from them: a moved endpoint, a described event, a changed constant. An overlay targets the authored documents, never a generated one. Only the framework applies the endpoints generation implies, inside `build`, so a caller passes only the state's overlays.

### 5. Relationship Resolution

The relationship resolver (`packages/blueprint-core/src/relationships.js`) processes `x-relationship` annotations on FK fields to determine how related resources should be represented in responses. The `style` property on each annotation controls the behavior:

| Style | Effect | Schema change |
|-------|--------|---------------|
| none (default) | `x-relationship` stays as metadata only | `personId` unchanged |
| `links-only` | `links` object added alongside FK field | `personId` + `links.person: "/persons/{id}"` |
| `expand` | FK field replaced with full object (or subset via `fields`) | `personId` → `person: {...}` |
| `include`, `embed` | Not implemented yet; the build stops | — |

**`x-relationship` is preserved in the build** — both `expand` and `links-only` fields retain their `x-relationship` annotation after resolution. The mock server reads this at runtime to determine which fields to expand and which to populate with links URIs. Downstream tools that don't understand this extension (e.g. `@hey-api/openapi-ts`) strip it before processing.

For the behavioral contract of each style, see [x-relationship](x-extensions.md#x-relationship).

### 6. Example Transform

After resolving relationships, `resolveExampleRelationships` applies the same transformations to the corresponding `*-openapi-examples.yaml` file:

- For **expand** fields: replaces FK values with the related record from the examples index
- For **links-only** fields: adds a `links` object with URI values (`"links.assignedTo": "/users/{id}"`)

The examples index is built from all examples files by resource type so cross-API lookups work.

### Packages' generators

A contract package can add files to the build with generators (`blueprint.yaml`, `generators`): commands in any language that read the set as JSON on stdin and write the files they add as JSON on stdout, as protoc plugins do. Each is given the set's documents, what core reads out of them, and the set's settings for its package (`packages` in the set's `blueprint.yaml`). Each names the step of the build or release it runs after: `build:load`, `build:overlay`, `build:core`, `build:validate` or `release`. Core's `build` runs the four build phases at the points they're named for. Within a phase, generators run in the order overlays apply: each package's after those of the packages it uses, and the set's own last, each package's in the order its `blueprint.yaml` lists them. Their overlays apply in that order too, so when two add to one array, such as an operation's `x-codeSamples`, the package used comes first. Loading ends with the set's overlays that extend a package's `blueprint.yaml`, so every generator reads each package as the set has it, and a set can replace a package's generator with its own.

Where a generator's files go depends on its phase:

- **`build:load`, `build:overlay` and `build:core`:** what it returns joins the set, `.yaml` files as contracts and overlays as changes to documents already in it, so the steps after them, validation included, apply to it. It goes under `generated/PACKAGE-NAME/`, or the folder the set's `outputs.generators` setting names. The manifest maps each package's folder there to its URL prefix, so those contracts keep their URLs when the build is read back.
- **`build:validate` and `release`:** these run once the build or the release passes validation, and none runs on one with errors. What they return is for people and tools, such as a site or clients, never contracts. It goes under `dist/PACKAGE-NAME/`, or the folder the set's `outputs.dist` setting names, as Maven and Gradle keep a build's documentation apart from what it compiles. The manifest names that folder, so nothing reads it as contracts, and a release doesn't carry the build's.

A generator that means to make contracts belongs in a phase before validation, so they're checked. See [Adding to the build](../guides/contract-packages.md#adding-to-the-build).

### 7. Release

Everything above is the build: `blueprint-build`, once, the same for every environment. `blueprint-release` releases it for an environment: the build together with that environment's config, as the Twelve-Factor App defines a release. Release never builds again: it reads the build's folder, writes the documents it changes, and copies the rest as built, but the build's `dist`.

An environment is a folder, as Kustomize keeps an overlay folder per environment:

```
environments/production/
  .env            its values for the ${VAR}s
  sign-in.yaml    an overlay: how its callers sign in
  routing.yaml    where its calls go, when something other than the mock answers them
  portal.yaml     any other file: config a tool reads for this environment
```

```bash
blueprint-build --spec=... --overlay=... --out=./build
blueprint-release --spec=./build --out=./release --environment=environments/production
```

The environment is named after its folder. Its values are the folder's `.env`, which it must have. Each OpenAPI Overlay document in it is an overlay, applied in name order. Its `routing.yaml` is its routing, and any other file is config the release carries. `--environment` is repeatable, for several environments in one run.

An environment can also be given as files, `--env-variables` with `--env-overlay`, `--routing` and `--config` for each:

```bash
blueprint-release --spec=./build --out=./release \
  --env-variables=production.env --env-overlay=sign-in.yaml --routing=routing.yaml --config=portal.yaml
```

Then it's named after its env file: `production.env` is production, and so is `.env.production`, as Vite names a mode's file. A plain `.env` takes its folder's name. A file that names no environment, a name that can't be a folder's, `dist`, and two environments of one name are refused. The rules are in `packages/blueprint-cli/scripts/lib/environments.js`.

Release does these things, in order:

1. **The environment's overlay**, if it has one, changes how callers sign in: the framework's `components/security-schemes.yaml`, and nothing else. An environment that signs in as the build does, such as a sandbox, has none. An overlay that changes any other document is refused: what the build generated from that document, such as a ruleset's graph or a state machine's endpoints, wouldn't follow the change. So is an action that doesn't apply, such as one whose file or target isn't there: it would leave the build's sign-in in place.
2. **The environment's env file**, `NAME=value` lines, fills in every `${NAME}` in every document: each context's address, which the build gave its APIs (`INTAKE_URL`), and any other value that differs by environment. A placeholder can be written in a contract, a build overlay or the environment's overlay; the build leaves it as written and carries it into what it generates, so a ruleset's `${INCOME_LIMIT}` is in its graph and its API too, and release fills them all in with the same value. A placeholder that is a whole value takes its value's type, so `default: ${INCOME_LIMIT}` with `INCOME_LIMIT=150` is the number 150. The process environment overrides a value the file declares, and supplies no others. A placeholder with no value stops the release, and nothing is written.
3. **Every domain API requires the release's sign-in**: a top-level `security` listing each scheme in the framework's `components/security-schemes.yaml`, and a `$ref` to each in `components.securitySchemes`. It's worked out here, once, from the schemes the release has, so the build has none. See [API security declarations](cross-cutting/identity-access.md#api-security-declarations).
4. **The release is validated and, when it passes, packages' `release` generators run** on it, so what they make, such as clients, has the environment's addresses and sign-in. `blueprint-release` writes what they return in the release's `dist/PACKAGE-NAME/`.
5. **The environment's config goes in the release's `config/`.** Its routing is checked against the release first. Each module a routing entry names as its handler, an adapter, is bundled with what it imports into `config/adapters/`, and the routing is rewritten to name the bundle, as serverless tools bundle each function's handler (AWS CDK's `NodejsFunction`, SST). So adapters can live anywhere in the source, shared by several environments, and the release still holds them. A package an adapter imports by name stays an import, found where the release runs. The other config files are copied as they are. Neither `.env` nor the overlays are copied, since the release has applied them.

Each release goes in a folder of its environment's name under `--out`:

```
release/production/
  .blueprint/manifest.yaml    the build's, with environment: production and config: config
  domains/… packages/…        the contracts, released
  config/
    routing.yaml
    adapters/whisper.js
    portal.yaml
  dist/                       what release-phase generators made, if any
```

A release stands on its own: whatever runs it needs nothing outside its folder.

Keep the set's overlays apart from an environment's. The set's own overlays apply to every environment: a state's changes, how its callers sign in, its sample data, in its `overlays/` folder, passed to `blueprint-build` with `--overlay`. Each environment has its own folder in `environments/`, with an overlay where its sign-in differs and an env file of its values.

```yaml
# environments/production/sign-in.yaml
overlay: 1.0.0
info:
  title: Production
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: $
    update:
      bearerAuth:
        type: openIdConnect
        openIdConnectUrl: ${SIGN_IN_URL}
  - target: $.callerId
    remove: true
```

```bash
# environments/production/.env
INTAKE_URL=https://benefits.example.gov/intake
WORKFLOW_URL=https://benefits.example.gov/workflow
PLATFORM_URL=https://benefits.example.gov/platform
SIGN_IN_URL=https://login.example.gov/.well-known/openid-configuration
```

The env file names every context in the release, the framework's `platform` included: release stops at the first address it has no value for, and names it. The address can be anywhere, with a path or without (`https://intake.example.gov`), or relative (`/intake`) when the API is served beside whatever calls it, as the explorer's page does.

Everything released is published: the explorer shows it, and clients are generated from it. Never write a secret in a contract, an overlay or an env file. What calls an outside service, such as an adapter, holds that service's credentials in its own deployment.

### What uses a release

This follows the split the Twelve-Factor App calls build, release, run (https://12factor.net/build-release-run): build once, release that build for each environment, and run only a release. Running the contracts in production is the implementer's application. The blueprint's own reference implementation is the mock, and like any runtime it takes a release:

- **The mock server**, `blueprint-mock --spec=release/production`, uses the release's routing, `config/routing.yaml`, unless it's given `--routing`.
- **The explorer's portal**, `blueprint-portal --build=build --release=release/dev --release=release/prod --out=portal`, puts together the explorer's site from the build with each release, so a reader can switch between them. See [the explorer's README](../../packages/blueprint-explorer/README.md).

An environment's routing and adapters are for the runtime that environment runs in. An adapter written for a page, such as one that transcribes with Whisper in the browser, belongs to an environment that runs in a page.

A client asks the running environment what it answers, rather than reading its routing: the platform's `GET /environment` (`getEnvironment`, in `platform-environment-openapi.yaml`) gives the environment's name and each operation it answers, with the narrower request it takes where routing chooses by a field, such as a transcription service's adapter answering only for `provider: whisper`. An operation answered outside the API that no route covers isn't listed. The idea is a FHIR server's capability statement (https://hl7.org/fhir/capabilitystatement.html), written with OpenAPI's and JSON Schema's own terms. The mock works it out from the routing it runs with; a deployment's own server answers from its own setup.

See [Decision 2](#decision-2-how-an-environment-differs).

### 8. Output

Built specs are written to the path specified by `--out` (in this repository, `packages/generated/build/`). The build mirrors the domain structure of the source specs but contains fully-merged, URL-rewritten, relationship-resolved artifacts, with the framework's and each contract package's files under `packages/` and the manifest in `.blueprint/` (see section 2, The Framework and Contract Packages).

Built specs preserve all `$ref` references; they are not inlined. This keeps the output readable and allows downstream tools (mock server, Postman generator) to follow references normally. For a tool that can't follow a `$ref` into another file, `blueprint-dereference` writes a copy of a build or release with every `$ref` inlined, as Redocly's `bundle --dereferenced` does. It reads the folder that's already written, so nothing is built a second time and no generator runs again, and it leaves out the `dist` folder.

```bash
blueprint-dereference --spec=./build --out=./dereferenced
```

`npm run release:local` releases the build for `dev-localhost`, the mock server on this machine at `localhost:1080` (`packages/safety-net-contracts/environments/dev-localhost.env`), into `packages/generated/release/dev-localhost/`, and that release is consumed by:
- `npm run validate` — every validation layer
- `npm run postman:generate` — produces the Postman collection
- `npm run mock:start` — the mock server relies on `x-relationship` annotations being present to drive expand and links-only behavior at runtime
- `npm run clients:typescript` — generates TypeScript clients; the client generator strips `x-relationship` annotations before passing specs to `@hey-api/openapi-ts`

## Invoking the Pipeline

The pipeline is driven by `packages/blueprint-cli/scripts/build.js` (bin: `blueprint-build`). Common npm scripts:

| Script | What it does |
|--------|-------------|
| `npm run build` | Run the full pipeline; write built specs to `packages/generated/build/` |
| `npm run release:local` | Release the build for `dev-localhost` to `packages/generated/release/dev-localhost/` |
| `npm run postman:generate` | Generate the Postman collection from the local release |

For all flags:

```bash
npm run build -- --help
```

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [State customization mechanism](#decision-1-state-customization-mechanism) | OpenAPI Overlay Specification over allOf inheritance, separate specs per state, or config-driven variants |
| 2 | [How an environment differs](#decision-2-how-an-environment-differs) | At release, an overlay for sign-in, then an env file filling every `${VAR}`; the environment's routing and other config travel in the release |

---

### Decision 1: State customization mechanism

**Status:** Decided

**What's being decided:** How states customize base contracts for their jurisdiction — enum values, additional fields, terminology differences, state-specific schemas — without forking the base repository.

**Considerations:**
- Safety net programs are 90%+ identical across states. The variation is real but proportional: a few enum values, a handful of state-specific fields, occasionally a fundamentally different schema for one resource.
- Any approach that requires states to maintain parallel copies of largely-identical specs creates a long-term maintenance burden — base fixes must be applied N times, and states drift apart.
- The OpenAPI Overlay Specification (v1.0.0, 2024) provides a standard declarative format for surgical modifications. Overlay actions target JSONPath expressions in base specs; changes are proportional to actual differences; overlays are auditable diffs. This is the pattern Redocly, Bump.sh, and other tooling vendors have aligned around.
- The blueprint extends the standard with actions of its own (`replace`, `add`, `rename`, and `append`, deprecated since `update` adds to arrays as the standard has it) and lets an overlay name the one file it changes with `extends` or the one context with `x-domain`; an action that matches several documents stops the build rather than applying to each. Build output is standard OpenAPI that works with any downstream tool.

**Options:**

| Option | Considered | Chosen |
|--------|------------|--------|
| Fork per state | Yes | No |
| `allOf` schema inheritance | Yes | No |
| Separate specs per state in one repo | Yes | No |
| Config-driven variants (custom format) | Yes | No |
| OpenAPI Overlay Specification | Yes | **Yes** |

*Reconsider if:* A state needs customizations that can't be expressed as JSONPath modifications (e.g., wholesale restructuring of domain organization), or if the Overlay Specification tooling ecosystem fails to mature.

---

### Decision 2: How an environment differs

**Status:** Decided

**What's being decided:** How one deployment's contracts differ from another's, such as signing in through a state's identity provider in production and naming the caller in a sandbox, while the contracts are built once for every deployment.

**Considerations:**
- The Twelve-Factor App splits build, release and run, and keeps what differs by deployment out of the build. Its config factor puts config in environment variables and advises against named environments.
- Most of what differs is a value, such as an address or a policy threshold. A value can be anywhere in the contracts, including in a ruleset whose graph is generated from it.
- One thing differs in shape: how callers sign in. A sandbox names the caller in a header; production uses the state's identity provider. A variable can't change a scheme's type.
- Kustomize writes what differs in one environment as an overlay on a shared base, and Flux substitutes `${VAR}`s across the result afterward. The set already uses OpenAPI overlays for a state's changes.
- Release doesn't regenerate, so an overlay that changed a ruleset, a state machine or a composition at release would leave what was generated from it stale.
- Everything released is published, so a secret stays with what runs.

**Options:**

| Option | Considered | Chosen |
|--------|------------|--------|
| `${VAR}` placeholders filled in at build, with `x-environments` markers to keep a node only in some environments | Yes | No |
| An overlay per environment that can change anything, applied at release | Yes | No |
| `${VAR}`s left for what runs the contracts to fill in | Yes | No |
| An overlay per environment for sign-in only, then an env file filling every `${VAR}`, both at release | Yes | **Yes** |

Filling in at build meant a build per environment, and markers spread what differs by environment through the contracts. An overlay that can change anything at release can change what generation read, leaving its output stale. Left for what runs them, `${VAR}`s reach a rules engine as text where it needs a number. Limiting the overlay to sign-in and filling every value at release, as Flux does after a Kustomize overlay, builds once, keeps what was generated consistent with its source, and gives every document the same value.

An event's type is the same in every deployment, as CloudEvents gives a type to whoever defines it. Which deployment sent an event is its `source`, from the set's `events.source`.

*Reconsider if:* Environments multiply to the point that each overlay repeats most of another's, which Twelve-Factor's warning about named environments is about.

---

## Testing

Integration tests run against a fixture-seeded server to exercise the full stack. See [Testing Guide](../guides/testing.md) for details.
