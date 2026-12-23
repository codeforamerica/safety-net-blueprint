---
description: "How the build applies overlays and adds what the contracts imply, and how a release fills in each environment."
---

# Build and Release

The build puts a [contract set](../guides/contract-sets.md) together: its own contracts, the framework's and its packages', with its [overlays](../guides/overlay-guide.md) applied and what the contracts imply generated, then validated. It's done once, the same for every environment. A release then fills in one environment's settings. Overlays are how a set changes contracts it took from a package without editing them. For validation and what else runs around the build, see [Contracts Build and Validation Pipeline](../../../blueprint-cli/docs/contracts-pipeline.md).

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
  1. Discover: the set's files, the      │
     framework's, and each contract      │
     package's                           │
        │                                │
        └────────────────────────────────┤
                                         ▼
                              2. Apply overlays
                                         │
                    ┌────────────────────┘
                    ▼
           3. Generation: action and composition
              requests, rules APIs, events AsyncAPI,
              enum values, event types, API addresses
                    │
                    ▼
           4. Relationship resolution and
           5. the example transform
                    │
                    ▼
           Rules graphs (part of 3)
                    │
                    ▼
           6. JSON Schema validation
                    │
                    ▼
           URL rewriting (part of 1)
                    │
                    ▼
              --out directory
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

### 1. The Framework and Contract Packages

A contract set's files aren't only its own. The build starts with `discover`, which finds:

- **The set's own files.** A set that uses contract packages is given as its `blueprint.yaml` (`--spec=path/to/blueprint.yaml`), and its files are those in the folders it lists as `sources` (the whole folder when it has none). A set given as a folder is that folder's files, and uses no packages, even when the folder is inside one.
- **The framework's contracts**, from the `blueprint-core` the build runs with (`blueprint-core/base-contracts/`). They're shared schemas, components and the platform domain, always kept. A domain with business meaning, such as transcription, is a package of its own, which comes along when the set depends on it.
- **Each contract package the set uses,** when it's given as its `blueprint.yaml`. A contract package is an npm package with a `blueprint.yaml` at its root. The set uses one by listing it as a dependency in the `package.json` beside its `blueprint.yaml`, and a package that depends on another brings that one too.

A file's kind, such as state machine, rules or overlay, comes from its content: the schema its `$schema` names, or its `openapi`, `asyncapi` or `overlay` field, not its file name.

Each file is known by a URL, as [Naming files by URL](../guides/contract-packages.md#naming-files-by-url) explains; the framework's prefix is `https://contracts.codeforamerica.org/core/`. A `$ref` to a URL that no file in the set or its packages has, and that no schema declares as its `$id`, is a validation error: the package isn't installed, or the set was given as a folder instead of its `blueprint.yaml`.

The build stops, naming what's wrong, when:

- a package the set uses gives no `url`;
- two packages use the same URL prefix, or one's is inside another's, since a URL under it could then mean a file in either;
- one package has two files at the same URL;
- one package is installed twice, naming where each copy is;
- a package the set uses makes settings, which only the set's own `blueprint.yaml` makes.

Validation also reports two files with the same URL, such as two schemas declaring one `$id` (`duplicate-url`), a scenario source that names no document in the set (`unknown-source`), and, in a domain that spans packages, two files that define the same route, resource name, event type, or operation id within one API, naming both.

```yaml
# In source spec (domains/tickets/tickets-openapi.yaml)
parameters:
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/LimitParam"
  - $ref: "https://contracts.codeforamerica.org/core/components/parameters.yaml#/OffsetParam"
```

At the end of the build, it writes each package's files under `packages/`, in a folder named for the package (`packages/@codeforamerica/blueprint-core/` for the framework), and rewrites every `$ref`, and every scenario source's `url`, that names a file by its URL into a relative path:

```yaml
# In build output (build/domains/tickets/tickets-openapi.yaml)
parameters:
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/LimitParam
  - $ref: ../../packages/@codeforamerica/blueprint-core/components/parameters.yaml#/OffsetParam
```

The relative path depends on where the file is in the output, so files at different depths get different prefixes. This follows the JSON Schema and OpenAPI practice of naming a document by a URL that identifies it, its `$id`, rather than by where it sits. Nothing is fetched from these URLs.

It also writes `.blueprint/manifest.yaml`, which describes the build: each package's folder in it, with its name, URL prefix, repository and source folders, the files the build made, a digest of the contracts, and the set's event source:

```yaml
# Written by blueprint-build. Don't edit.
build: sha256:ce4ff00c…         # a digest of the build's contracts
events:
  source: https://tickets.example.org/   # the set's events.source; left out when it sets none
dist: dist                      # what generators made for people, never contracts
packages:
  - name: '@your-org/tickets'
    url: https://contracts.example.org/tickets/
    folder: .
    repository:                 # from its package.json, as a browser opens it
      url: https://github.com/your-org/tickets
    sources: [contracts]        # from its blueprint.yaml
    generated:                  # what the build made in its folder, in no repository
      - tickets-events-asyncapi.yaml
  - name: '@codeforamerica/blueprint-core'
    url: https://contracts.codeforamerica.org/core/
    folder: packages/@codeforamerica/blueprint-core
    repository:
      url: https://github.com/codeforamerica/safety-net-blueprint
      directory: packages/blueprint-core
    sources: [base-contracts]
```

With it, the tools that read a build or a release:

- **know the folder is built,** so they don't add the framework a second time; a folder that holds the framework's files but no manifest is refused;
- **know each file's URL and package,** so an overlay at release still names a file by its URL, and release can run each package's generators;
- **can link each file to its source,** as the Explorer does;
- **give the mock server's events the set's `source`;**
- **skip the folders that hold no contracts,** `dist` and, in a release, `config`;
- **can tell several releases are of one build,** by the digest, as `blueprint-portal` does.

`blueprint-release` writes the manifest into each release, with the environment's name, and `blueprint-bundle-contracts` carries it into the single JSON file it bundles a set into.

### 2. Apply Overlays

If `--overlay` is given, `blueprint-build` applies the overlay files there to the contracts. Overlays can target any YAML contract, including `*-openapi.yaml`, `*-state-machine.yaml` and `*-compositions.yaml` files. See [Overlay Actions](../guides/overlay-guide.md#overlay-actions) for what an overlay can do.

`--overlay` takes a file or a directory. In a directory, the build finds every `.yaml` file with `overlay: 1.0.0` at its top level, at any depth, and applies them in alphabetical order. `--overlay` can be given more than once, and the paths are applied in the order given. They come after the overlays of the contract packages the set uses, which the build applies itself: the overlay files in each package's sources, each package's after those of the packages it uses, as Kustomize applies a base's own patches before those of the overlay that uses it.

Settings that apply to the whole set, such as `relationships.style` and `events.source`, are in the set's `blueprint.yaml`, not in an overlay: they change no document. See [Settings](../guides/contract-sets.md#settings) for the full reference. An overlay with a `config:` block stops the build, with the lines to move to `blueprint.yaml`. Build a set that has settings from its `blueprint.yaml`: one given as a folder whose `blueprint.yaml` makes settings is refused, since they'd be left out. A value the schema allows that the build doesn't support, such as `casing: snake_case`, stops the build, naming the value that works.

### 3. Generation

After overlays have been applied, `blueprint-build` adds what the contracts imply:

**Action requests** — from each `*-state-machine.yaml`, a request for each action (e.g. `POST /tickets/{ticketId}/resolve`).

**Composition requests and schemas** — from each `*-compositions.yaml`, composite view requests (e.g. `GET /orders/{orderId}/summary`), state requests (e.g. `PATCH /orders/{orderId}/review-progress/{section}`), and their request and response schemas. A composition that sets `parentLink: true` also adds `_links.<compositionId>` to the parent resource's response schema. See [Resource Composition](resource-composition.md).

**Rules APIs** — beside each rules file, an OpenAPI document of its evaluate requests (`orders-rules-openapi.yaml` beside `orders-rules.yaml`).

**Events AsyncAPI** — beside each OpenAPI document, `<name>-events-asyncapi.yaml`: every event its resources send — created, updated and deleted, and each attached state machine's `emits:` — with the shape of each event's data. A hand-written AsyncAPI document holds only events not backed by a resource.

**Enum values** — a field with [`x-enum-source`](../conventions/extensions.md#x-enum-source) takes its allowed values from another contract, such as a state machine's states, a domain's SLA types or a registry's entries; the build writes them in as the field's `enum`, so they can't fall out of step.

**Event types** — an `emit:` step that names an event by its short id gets the event's full type, `{domain}.{resource}.{id}`.

**Rules graphs** — beside each rules file, one compiled graph per ruleset (`orders-discount-graph.yaml`), which the rules engine evaluates. They're compiled from the rules as overlays left them, and validated against `graph-schema.yaml` like any contract.

**Each API's address** — where an API is deployed differs by environment, so a contract doesn't say: the build gives every OpenAPI document one server, a placeholder its environment's env file fills in at release. It's named for the API's domain, upper-cased, with dashes as underscores and `_URL` after: every document in `tickets` is at `${TICKETS_URL}`, since a domain's documents are one API, and `order-payments`' at `${ORDER_PAYMENTS_URL}`. An adapter's operations are answered by a service of their own, so they're at their API's adapter address: the domain's, `${TICKETS_ADAPTER_URL}`, or for an API declared within it (`info.x-api`), the domain's and the API's, `${TRANSCRIPTION_SESSIONS_ADAPTER_URL}`. Servers a contract declares are replaced, with a warning. Until release, the address is still the placeholder, so the API's path isn't known: the route check compares only APIs that share a placeholder, which share an address in every release.

```yaml
# The build's tickets-openapi.yaml
servers:
  - url: ${TICKETS_URL}
```

Generation runs after overlays, so a set's changes to state machines, compositions and rulesets are reflected in everything generated from them: a moved endpoint, a described event, a changed constant. An overlay targets the authored documents, never a generated one. Only the framework applies what generation implies, inside `build`, so a caller passes only the set's own overlays.

### 4. Relationship Resolution

A field holding another record's id, such as `assignedToId`, can declare the record it refers to with [`x-relationship`](../conventions/extensions.md#x-relationship). The build decides how each such field appears in responses. The set's `relationships.style`, in its `blueprint.yaml`, sets the style for every relationship, and a relationship's own `style` overrides it:

| Style | Effect | Schema change |
|-------|--------|---------------|
| none (default) | `x-relationship` stays as metadata only | `assignedToId` unchanged |
| `links-only` | `links` object added beside the id field | `assignedToId` + `links.assignedTo: "/users/{id}"` |
| `expand` | Id field replaced with the full record (or the fields `fields` lists) | `assignedToId` → `assignedTo: {...}` |
| `include`, `embed` | Not supported; the build stops | — |

**`x-relationship` stays in the build** after resolution, on both `expand` and `links-only` fields. The mock server reads it at runtime to decide which fields to expand and which to fill with links. `blueprint-generate-ts-clients` strips it before passing specs to `@hey-api/openapi-ts`.

### 5. Example Transform

After resolving relationships, the build applies the same changes to each `*-openapi-examples.yaml` file:

- For **expand** fields: replaces each id with the related record from the examples.
- For **links-only** fields: adds a `links` object with URI values (`"links.assignedTo": "/users/{id}"`).

The examples from every file are indexed by resource type, so a record in one API's examples can be found from another's.

### 6. JSON Schema Validation

After generation, the build validates every document whose `$schema` names a schema by its URL, such as state machines, annotations, registries, config files and contracts of a package's own type, against that schema. OpenAPI documents are validated separately after the build. A document that fails its schema stops the build before anything is written.

It runs here, not earlier, because:

- **Overlays have been applied.** The framework's enums, such as `RoleType` in `defs/enums.yaml`, are minimal; a set extends them with an overlay, such as adding its own roles to `RoleType`. Validating before overlays would reject every file that uses an added value.
- **URLs haven't been rewritten yet.** Cross-schema `$ref`s still name files by their URLs, which is how the validator finds them.

A `$schema` naming a framework schema by file name alone is an error giving the URL to use.

### Packages' generators

A contract package can add files to the build with generators (`blueprint.yaml`, `generators`): commands in any language that read the set as JSON on stdin and write the files they add as JSON on stdout. Each is given the set's documents, what core reads out of them, and the set's settings for its package (`packages` in the set's `blueprint.yaml`). Each names the step of the build or release it runs after: `build:load`, `build:overlay`, `build:core`, `build:validate` or `release`. Within a phase, generators run in the order overlays apply: each package's after those of the packages it uses, and the set's own last, each package's in the order its `blueprint.yaml` lists them. Their overlays apply in that order too, so when two add to one array, such as an operation's `x-codeSamples`, the package used comes first. Loading ends with the set's overlays that extend a package's `blueprint.yaml`, so every generator reads each package as the set has it, and a set can replace a package's generator with its own.

Where a generator's files go depends on its phase:

- **`build:load`, `build:overlay` and `build:core`:** what it returns joins the set, `.yaml` files as contracts and overlays as changes to documents already in it, so the steps after them, validation included, apply to it. It goes under `generated/PACKAGE-NAME/`, or the folder the set's `outputs.generators` setting names. The manifest maps each package's folder there to its URL prefix, so those contracts keep their URLs when the build is read back.
- **`build:validate` and `release`:** these run once the build or the release passes validation, and none runs on one with errors. What they return is for people and tools, such as a site or clients, never contracts. It goes under `dist/PACKAGE-NAME/`, or the folder the set's `outputs.dist` setting names. The manifest names that folder, so nothing reads it as contracts, and a release doesn't carry the build's.

A generator that means to make contracts belongs in a phase before validation, so they're checked. See [Adding to the build](../guides/contract-packages.md#adding-to-the-build).

### 7. Release

Everything above is the build: `blueprint-build`, once, the same for every environment. `blueprint-release` releases it for an environment: the build together with that environment's config, as the Twelve-Factor App defines a release. Release never builds again: it reads the build's folder, writes the documents it changes, and copies the rest as built, except the build's `dist`.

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

The environment is named after its folder. Its values are the folder's `.env`, which it must have. Each OpenAPI Overlay document in it is an overlay, applied in name order. Its `routing.yaml` is its [routing](routing.md), and any other file is config the release carries. `--environment` is repeatable, for several environments in one run.

An environment can also be given as files, `--env-variables` with `--env-overlay`, `--routing` and `--config` for each:

```bash
blueprint-release --spec=./build --out=./release \
  --env-variables=production.env --env-overlay=sign-in.yaml --routing=routing.yaml --config=portal.yaml
```

Then it's named after its env file: `production.env` is production, and so is `.env.production`. A plain `.env` takes its folder's name. A file that names no environment, a name that can't be a folder's, `dist`, and two environments of one name are refused.

Release does these things, in order:

1. **The environment's overlay**, if it has one, changes how callers sign in: the framework's `components/security-schemes.yaml`, and nothing else. An environment that signs in as the build does, such as a sandbox, has none. An overlay that changes any other document is refused: what the build generated from that document, such as a ruleset's graph or a state machine's endpoints, wouldn't follow the change. So is an action that doesn't apply, such as one whose file or target isn't there: it would leave the build's sign-in in place.
2. **The environment's env file**, `NAME=value` lines, fills in every `${NAME}` in every document: each domain's address, which the build gave its APIs (`TICKETS_URL`), and any other value that differs by environment. A placeholder can be written in a contract, a build overlay or the environment's overlay; the build leaves it as written and carries it into what it generates, so a ruleset's `${REVIEW_THRESHOLD}` is in its graph and its API too, and release fills them all in with the same value. A placeholder that is a whole value takes its value's type, so `default: ${REVIEW_THRESHOLD}` with `REVIEW_THRESHOLD=150` is the number 150. The process environment overrides a value the file declares, and supplies no others. A placeholder with no value stops the release, and nothing is written.
3. **Every domain API requires the release's sign-in**: a top-level `security` listing each scheme in the framework's `components/security-schemes.yaml`, and a `$ref` to each in `components.securitySchemes`. It's worked out here, once, from the schemes the release has, so the build has none. See [API security declarations](identity-access.md#api-security-declarations).
4. **The release is validated and, when it passes, packages' `release` generators run** on it, so what they make, such as clients, has the environment's addresses and sign-in. `blueprint-release` writes what they return in the release's `dist/PACKAGE-NAME/`.
5. **The environment's config goes in the release's `config/`.** Its routing is checked against the release first. Each module a routing entry names as its handler, an adapter, is bundled with what it imports into `config/adapters/`, and the routing is rewritten to name the bundle. So adapters can live anywhere in the source, shared by several environments, and the release still holds them. A package an adapter imports by name stays an import, found where the release runs. The other config files are copied as they are. Neither `.env` nor the overlays are copied, since the release has applied them.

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

Keep the set's overlays apart from an environment's. The set's own overlays apply to every environment: its changes to its packages' contracts, how its callers sign in, its sample data, in its `overlays/` folder, passed to `blueprint-build` with `--overlay`. Each environment has its own folder in `environments/`, with an overlay where its sign-in differs and an env file of its values.

This overlay replaces the framework's default sign-in, the `callerId` scheme (an `X-Caller-Id` header naming the caller), with OpenID Connect. `x-caller` names the token claims that identify the caller, as [API security declarations](identity-access.md#api-security-declarations) explains:

```yaml
# environments/production/sign-in.yaml
overlay: 1.0.0
info:
  title: Production sign-in
  version: 1.0.0
extends: https://contracts.codeforamerica.org/core/components/security-schemes.yaml
actions:
  - target: $
    description: Callers sign in with the organization's identity provider
    update:
      signIn:
        type: openIdConnect
        openIdConnectUrl: ${SIGN_IN_URL}
        x-caller:
          id: sub
          roles: roles
  - target: $.callerId
    description: Callers sign in instead of naming themselves
    remove: true
```

```bash
# environments/production/.env
TICKETS_URL=https://api.example.org/tickets
NOTIFICATIONS_URL=https://api.example.org/notifications
PLATFORM_URL=https://api.example.org/platform
SIGN_IN_URL=https://login.example.org/.well-known/openid-configuration
```

The env file names every domain in the release, the framework's `platform` included: release stops at the first address it has no value for, and names it. The address can be anywhere, with a path or without (`https://tickets.example.org`), or relative (`/tickets`) when the API is served beside whatever calls it, as the Explorer's page does.

Everything released is published: the Explorer shows it, and clients are generated from it. Never write a secret in a contract, an overlay or an env file. What calls an outside service, such as an adapter, holds that service's credentials in its own deployment.

### What uses a release

This follows the split the Twelve-Factor App calls build, release, run (https://12factor.net/build-release-run): build once, release that build for each environment, and run only a release. Running the contracts in production is the implementer's application. The blueprint's own reference implementation is the mock, and like any runtime it takes a release:

- **The mock server**, `blueprint-mock --spec=release/production`, uses the release's routing, `config/routing.yaml`, unless it's given `--routing`.
- **The Explorer's portal**, `blueprint-portal --build=build --release=release/dev --release=release/prod --out=portal`, puts together the Explorer's site from the build with each release, so a reader can switch between them. See [the Explorer's README](../../../blueprint-explorer/README.md).

An environment's routing and adapters are for the runtime that environment runs in. An adapter written for a page, such as one that transcribes with Whisper in the browser, belongs to an environment that runs in a page.

See [Decision 2](../decisions/build-and-release-0002-how-an-environment-differs.md).

### 8. Output

Built specs are written to the path specified by `--out`. The build mirrors the domain structure of the source specs but contains fully-merged, URL-rewritten, relationship-resolved contracts, with the framework's and each contract package's files under `packages/` and the manifest in `.blueprint/` (see [section 1](#1-the-framework-and-contract-packages)).

Built specs keep every `$ref`; nothing is inlined. This keeps the output readable and lets downstream tools follow references normally. For a tool that can't follow a `$ref` into another file, `blueprint-dereference` writes a copy of a build or release with every `$ref` inlined. It reads the folder that's already written, so nothing is built a second time and no generator runs again, and it leaves out the `dist` folder.

```bash
blueprint-dereference --spec=./build --out=./dereferenced
```

A release is what the other tools take:

- `blueprint-validate` runs every validation layer.
- `blueprint-generate-postman-collection` produces a Postman collection.
- `blueprint-mock` serves it; the mock relies on the `x-relationship` annotations to drive expand and links-only behavior at runtime.
- `blueprint-generate-ts-clients` generates TypeScript clients.

## Invoking the Pipeline

The build is `blueprint-build` and the release `blueprint-release`, both from `@codeforamerica/blueprint-cli`:

```bash
npx blueprint-build --spec=./blueprint.yaml --overlay=./overlays --out=./build
npx blueprint-release --spec=./build --environment=./environments/local --out=./release
```

For all flags:

```bash
npx blueprint-build --help
npx blueprint-release --help
```

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Customization mechanism](../decisions/build-and-release-0001-state-customization-mechanism.md) | OpenAPI Overlay Specification over allOf inheritance, a separate copy of the specs for each deployment, or config-driven variants |
| 2 | [How an environment differs](../decisions/build-and-release-0002-how-an-environment-differs.md) | At release, an overlay for sign-in, then an env file filling every `${VAR}`; the environment's routing and other config travel in the release |
