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
                blueprint.yaml          (the set's, and each package's in its folder)
                .blueprint/
                  manifest.yaml         (marks the folder as built)
```

## Pipeline Stages

### 1. Apply Overlays

If `--overlay` is specified, `blueprint-build` applies all overlay files in the given directory to the base specs. Overlays can target any YAML file in the spec directory — including `*-openapi.yaml`, `*-state-machine.yaml`, and `*-compositions.yaml` files.

The overlay resolver (`packages/blueprint-core/src/overlay/overlay-resolver.js`) applies each overlay's actions; see [Overlay Actions](../guides/overlay-guide.md#overlay-actions) for what they are.

The overlay path is specified via the `--overlay` flag to `blueprint-build`. It can be a single file or a directory. When given a directory, the resolver walks it recursively and discovers all `.yaml` files with `overlay: 1.0.0` at the top level, applying them in alphabetical order. `--overlay` can be given more than once, and the paths are applied in the order given. They come after the overlays of the contract packages the set uses, which the build applies itself, without being given: the overlay files in each package's sources, each package's after those of the packages it uses. This is how Kustomize applies a base's own patches before those of the overlay that uses it.

Settings that apply to the whole set, such as `relationships.style`, `events.source` and `capabilities`, which chooses the framework's capabilities to include, are in the set's `blueprint.yaml`, not in an overlay: they change no document. See [Settings](../guides/contract-sets.md#settings) for the full reference. An overlay that still has the `config:` block they were once in stops the build, with the lines to move. Build a set that has settings from its `blueprint.yaml`: one given as a folder whose `blueprint.yaml` makes settings is refused, since they'd be left out. A value the schema allows but nothing implements yet, such as `casing: snake_case`, stops the build, naming the value that works.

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
- **The framework's contracts**, from the `blueprint-core` the build runs with (`blueprint-core/base-contracts/`). Shared schemas, components and the platform domain are always kept. Every other framework file declares the capability it belongs to, and is kept only when the set's `blueprint.yaml` lists that capability in `capabilities`. A name no framework file declares stops the build, listing the ones they do. A reference into a capability the set hasn't listed — a scenario calling one of its operations, a file in a domain only it defines — fails validation, naming that capability.
- **Each contract package the set uses,** when it's given as its `blueprint.yaml`. A contract package is an npm package with a `blueprint.yaml` at its root. The set uses one by listing it as a dependency in the `package.json` beside its `blueprint.yaml`, and a package that depends on another brings that one too.

Each file is known by a URL, as [Naming files by URL](../guides/contract-packages.md#naming-files-by-url) explains; the framework's prefix is `https://blueprint.codeforamerica.org/core/`. A `$ref` to a URL that no file in the set or its packages has, and that no schema declares as its `$id`, is a validation error: the package isn't installed, or the set was given as a folder instead of its `blueprint.yaml`.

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
  - $ref: "https://blueprint.codeforamerica.org/core/components/parameters.yaml#/LimitParam"
  - $ref: "https://blueprint.codeforamerica.org/core/components/parameters.yaml#/OffsetParam"
```

The build writes each package's files under `packages/`, in a folder named for the package (`packages/@codeforamerica/blueprint-core/` for the framework), and rewrites every `$ref`, and every scenario source's `url`, that names a file by its URL into a relative path:

```yaml
# In build output (packages/generated/build/domains/intake/intake-openapi.yaml)
parameters:
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/LimitParam
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/OffsetParam
```

The relative path depends on where the file is in the output, so files at different depths get different prefixes.

It also writes `.blueprint/manifest.yaml`, which lists each package's folder in the build, the set's own included at `.`, with its npm name and the URL prefix its `blueprint.yaml` gives, if any, and how the build names events, as Vite writes `.vite/manifest.json`:

```yaml
# Written by blueprint-build. Don't edit.
events:
  source: https://dss.ca.gov/   # the set's events.source; left out when it sets none
packages:
  - name: '@codeforamerica/blueprint-safety-net-contracts'
    url: https://blueprint.codeforamerica.org/safety-net/
    folder: .
  - name: '@codeforamerica/blueprint-core'
    url: https://blueprint.codeforamerica.org/core/
    folder: packages/@codeforamerica/blueprint-core
```

The manifest does four things. It marks the folder as built, so `discover` on a build, as `blueprint-release` and the mock run, reads only the build's files and doesn't add the framework a second time. It gives each built file back its URL, so an overlay at release still names a framework file by its URL. It gives each built file back the package it came from, which a build's folder has no `package.json` to say, so release can run a package's generators, the set's own included. And it tells the mock where the system's events are from, so the events the mock sends, a record's created, updated and deleted among them, carry the set's `source`. `blueprint-release` copies it into the release, and `blueprint-bundle-contracts` carries it into the artifact. A folder that holds the framework's files but no manifest is refused, since its files would be counted twice.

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
  `https://blueprint.codeforamerica.org/...` URLs at this point. AJV resolves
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

A contract package can add files to the build with generators (`blueprint.yaml`, `generators`): commands in any language that read the set as JSON and return the files they add. Each names the step of the build or release it runs after: `build:load`, `build:overlay`, `build:core`, `build:validate` or `release`. Core's `build` runs the four build phases at the points they're named for. Loading ends with the set's overlays that extend a package's `blueprint.yaml`, so every generator reads each package as the set has it, and a set can replace a package's generator with its own. What `build:load`, `build:overlay` and `build:core` generators return joins the set, `.yaml` files as contracts and overlays as changes to documents already in it, so the steps after them, validation included, apply to it; the manifest maps each package's `generated/PACKAGE-NAME/` folder to its URL prefix, so those contracts keep their URLs when the build is read back. `build:validate` generators run once the build passes validation, and none runs on a build with errors. `build` returns every file that isn't a contract, and `blueprint-build` writes each package's under `generated/PACKAGE-NAME/`, or the folder the set's `outputs.generators` setting names in place of `generated`. Core's `release` runs the `release` phase once the release passes validation (section 7). See [Adding to the build](../guides/contract-packages.md#adding-to-the-build).

### 7. Release

Everything above is the build: `blueprint-build`, once, the same for every environment. Nothing runs the build. `blueprint-release` releases it for one environment, and the mock, the explorer or an implementation runs the release. Release never builds again: it reads the build's folder, writes the documents it changes, and copies the rest as built.

```bash
blueprint-build --spec=... --overlay=... --out=./build
blueprint-release --spec=./build --out=./released \
  --env-overlay=environments/production.yaml --env-variables=environments/production.env
```

Release does three things, in order:

1. **The environment's overlay**, if it has one, changes how callers sign in: the framework's `components/security-schemes.yaml`, and nothing else. An environment that signs in as the build does, such as a sandbox, has none. An overlay that changes any other document is refused: what the build generated from that document, such as a ruleset's graph or a state machine's endpoints, wouldn't follow the change. So is an action that doesn't apply, such as one whose file or target isn't there: it would leave the build's sign-in in place.
2. **The environment's env file**, `NAME=value` lines, fills in every `${NAME}` in every document: each context's address, which the build gave its APIs (`INTAKE_URL`), and any other value that differs by environment. A placeholder can be written in a contract, a build overlay or the environment's overlay; the build leaves it as written and carries it into what it generates, so a ruleset's `${INCOME_LIMIT}` is in its graph and its API too, and release fills them all in with the same value. A placeholder that is a whole value takes its value's type, so `default: ${INCOME_LIMIT}` with `INCOME_LIMIT=150` is the number 150. The process environment overrides a value the file declares, and supplies no others. A placeholder with no value stops the release, and nothing is written.
3. **Every domain API requires the release's sign-in**: a top-level `security` listing each scheme in the framework's `components/security-schemes.yaml`, and a `$ref` to each in `components.securitySchemes`. It's worked out here, once, from the schemes the release has, so the build has none. See [API security declarations](cross-cutting/identity-access.md#api-security-declarations).
4. **The release is validated and, when it passes, packages' `release` generators run** on it, so what they make, such as clients, has the environment's addresses and sign-in. `blueprint-release` writes what they return under `--out`, each package's under `generated/PACKAGE-NAME/`. Only Node's `release` runs them: the explorer releases the build in the page, which can't run a command.

Keep the set's overlays apart from an environment's. The set's own overlays apply to every environment: a state's changes, how its callers sign in, its sample data, in its `overlays/` folder, passed to `blueprint-build` with `--overlay`. Each environment has, in `environments/`, named for it, an overlay where its sign-in differs (`production.yaml`) and an env file of its values (`production.env`).

```yaml
# environments/production.yaml
overlay: 1.0.0
info:
  title: Production
  version: 1.0.0
extends: https://blueprint.codeforamerica.org/core/components/security-schemes.yaml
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
# environments/production.env
INTAKE_URL=https://benefits.example.gov/intake
WORKFLOW_URL=https://benefits.example.gov/workflow
PLATFORM_URL=https://benefits.example.gov/platform
SIGN_IN_URL=https://login.example.gov/.well-known/openid-configuration
```

The env file names every context in the release, the framework's `platform` included: release stops at the first address it has no value for, and names it. The address can be anywhere, with a path or without (`https://intake.example.gov`), or relative (`/intake`) when the API is served beside whatever calls it, as the explorer's page does.

Everything released is published: the explorer shows it, and clients are generated from it. Never write a secret in a contract, an overlay or an env file. What calls an outside service, such as an adapter, holds that service's credentials in its own deployment.

### Build, release, run

This is the split the Twelve-Factor App calls build, release, run (https://12factor.net/build-release-run): build once, release that build for each environment, and run only a release. The release's steps are core's `release`. `blueprint-release` runs it on a build's folder; the explorer is built from the build and runs it in the browser for the environment a reader picks. See [Decision 2](#decision-2-how-an-environment-differs).

### 8. Output

Built specs are written to the path specified by `--out` (in this repository, `packages/generated/build/`). The build mirrors the domain structure of the source specs but contains fully-merged, URL-rewritten, relationship-resolved artifacts, with the framework's and each contract package's files under `packages/` and the manifest in `.blueprint/` (see section 2, The Framework and Contract Packages).

By default, built specs preserve all `$ref` references — they are not inlined. This keeps the output readable and allows downstream tools (mock server, Postman generator) to follow references normally. Pass `--bundle` to inline all `$ref`s and produce self-contained single-file specs per domain — useful when distributing specs to external consumers or feeding them to tools that don't handle multi-file specs well.

```bash
# Default: preserve $refs
npm run build

# Bundled: inline all $refs into self-contained files
npm run build -- --bundle
```

`npm run release:local` releases the build for `dev-localhost`, the mock server on this machine at `localhost:1080` (`packages/safety-net-contracts/environments/dev-localhost.env`), into `packages/generated/released/dev-localhost/`, and that release is consumed by:
- `npm run validate` — every validation layer
- `npm run postman:generate` — produces the Postman collection
- `npm run mock:start` — the mock server relies on `x-relationship` annotations being present to drive expand and links-only behavior at runtime
- `npm run clients:typescript` — generates TypeScript clients; the client generator strips `x-relationship` annotations before passing specs to `@hey-api/openapi-ts`

## Invoking the Pipeline

The pipeline is driven by `packages/blueprint-cli/scripts/build.js` (bin: `blueprint-build`). Common npm scripts:

| Script | What it does |
|--------|-------------|
| `npm run build` | Run the full pipeline; write built specs to `packages/generated/build/` |
| `npm run release:local` | Release the build for `dev-localhost` to `packages/generated/released/dev-localhost/` |
| `npm run postman:generate` | Generate the Postman collection from the local release |

For all flags:

```bash
npm run build -- --help
```

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [State customization mechanism](#decision-1-state-customization-mechanism) | OpenAPI Overlay Specification over allOf inheritance, separate specs per state, or config-driven variants |
| 2 | [How an environment differs](#decision-2-how-an-environment-differs) | At release, an overlay for sign-in, then an env file filling every `${VAR}` |

---

### Decision 1: State customization mechanism

**Status:** Decided

**What's being decided:** How states customize base contracts for their jurisdiction — enum values, additional fields, terminology differences, state-specific schemas — without forking the base repository.

**Considerations:**
- Safety net programs are 90%+ identical across states. The variation is real but proportional: a few enum values, a handful of state-specific fields, occasionally a fundamentally different schema for one resource.
- Any approach that requires states to maintain parallel copies of largely-identical specs creates a long-term maintenance burden — base fixes must be applied N times, and states drift apart.
- The OpenAPI Overlay Specification (v1.0.0, 2024) provides a standard declarative format for surgical modifications. Overlay actions target JSONPath expressions in base specs; changes are proportional to actual differences; overlays are auditable diffs. This is the pattern Redocly, Bump.sh, and other tooling vendors have aligned around.
- The blueprint extends the standard with four actions of its own (`replace`, `append`, `add`, `rename`) and lets an overlay name the one file it changes with `extends` or the one context with `x-domain`; an action that matches several documents stops the build rather than applying to each. Build output is standard OpenAPI that works with any downstream tool.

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
