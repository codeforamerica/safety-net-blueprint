# @codeforamerica/blueprint-explorer

> Static documentation generator for Blueprint framework projects — contract reference, state machine diagrams, event catalog, and data dictionaries

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-explorer.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-explorer)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-explorer.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

## What It Does

Generates a set of static HTML reference tools from resolved Blueprint contract artifacts. Point it at your built specs to produce a browsable documentation hub that can be published as a GitHub Pages site or any static host.

| Tool | Description |
|------|-------------|
| **API Reference** | Endpoint docs derived from built OpenAPI specs — parameters, request/response schemas, status codes, and links to related state machine transitions. Each operation shows its call as curl and through the generated TypeScript client, and with Try it on, sends it to the mock running in the page |
| **State Machine Docs** | Full state machine reference — states, transitions, guard conditions, actor restrictions, and event subscriptions per resource |
| **Event Catalog** | Cross-domain event index — every emitted event with its publisher, payload schema, and known subscribers |
| **Data Dictionaries** | Field-level reference derived from writable schemas — field names, types, policy citations, and data classifications |
| **Context Map** | Domain relationship diagram showing cross-domain data dependencies |
| **Scenarios** | The Arazzo scenarios, played a step at a time against the mock server running in the browser, built from the contracts. Works served or opened from disk. The mock's files go in `mock/`, shared by every page that runs it, and the records you make carry from page to page within a browser tab. Reloading a page starts again from the sample records. Set `first_tour` in `config.yaml` to choose the scenario it opens with |

Each API reference page with operations has a **Try it** switch at the top, which works like a browser's developer tools. Off, the page is the reference. On, each operation becomes its request, with Send and the response, and the Activity pane docks beside the page, or along the bottom of a narrow window. Under a response, a line says how many events the call set off and opens Activity at that request. Activity logs each request Try it sends, with its response and the events it set off: a record of what happened, with nothing to do in it but read it. Clear empties the log. The records carry over from page to page in the browser tab, and a reload puts back the sample records. The switch holds for the tab.

The Scenarios page runs a mock of its own, so running a scenario never touches what you made with Try it. Picking a scenario, or Start over, starts it on a fresh mock with the sample records.

### Playground

The playground is where a designer tries what the contracts can do, as it's used in a moment of a service, live in the browser. A site turns on each moment in `config.yaml`, and the home page gets a Playground card. The first moment is a conversation: two people talk or type, and the conversation is kept as a transcript.

```yaml
playground:
  moments:
    conversation:
      title: The interview          # optional; "A conversation" by default
      description: A caseworker interviews someone applying for benefits.   # optional; none by default
      spoken: 7a1e0c2d-0000-4000-8000-0000000000b1   # a transcription profile the site's routing transcribes
      typed: 7a1e0c2d-0000-4000-8000-0000000000b3    # a profile with no service
      sample: samples/conversation.m4a               # optional audio, relative to config.yaml
```

- **Spoken:** the person picks the site's sample conversation, when it has one; their microphone, in the room; their microphone and a call's tab, on a call, each on a channel of its own (Chrome and Edge share a tab's sound); or an audio file. Then they start, and watch lines arrive, with the line still being heard in grey. It runs the mock in the page, in the environment picked in the header, so the session's adapter is whatever that environment's routing names: the harness's Whisper adapter under dev-browser, or a real service's adapter in another.
- **Typed:** a message box for each speaker the contracts' `Speaker` schema lists, each message added to the transcript as it's sent.
- **Pause** and **Resume**, the contracts' own commands, take the conversation off the record and back on it, and the transcript marks the stretch. The status line names each state and says what it means, from its description in the contracts.
- **The profile** the conversation runs under is shown, and its quiet-time limit can be changed before starting, through the profiles API. The page plays the timer service, so a quiet conversation closes itself when the limit runs out.
- **Things to notice:** a list beside the conversation, each item opening to when you'd see it and how to try it, with links to the scenarios that show it step by step.
- **The header** has the environment picker and Sign in, as the API reference pages do with Try it on. A call that needs the visitor signed in, such as a service's credentials request, asks first. Under the first environment, the mock, nothing asks.
- **Activity** is behind a switch, closed until asked for: the same log as the API reference's.

Either profile can be left out, and the moment offers only the other. The build fails, saying why, when a profile isn't in the contracts or an operation the conversation calls isn't. Where each operation is served, each object's actions and who can speak all come from the contracts. The reference pages of the APIs in the conversation's capability (their `x-capability`, `transcripts` in the framework) link to the moment.

## Usage

```bash
# Build every page
node build.js --content=./packages/safety-net-explorer --spec=./build

# Build one page, then the hub
node build.js --content=./packages/safety-net-explorer --spec=./build --only=api-reference
```

`--spec` is the build, the folder `blueprint-build` wrote, and `--content` is where the site goes, with its `config.yaml`. `--only` names one section, by the names `hide` takes, which `schemas/config.schema.json` lists; a name that isn't one fails with the list. The CLI's `blueprint-build-explorer` does the same, with the site's configuration in a folder of its own.

From code, `buildSite` does it:

```js
import { buildSite } from '@codeforamerica/blueprint-explorer';

await buildSite({ builtDir: './build', outDir: './site', configDir: './explorer', only: 'api-reference' });
```

`configDir` defaults to `outDir`, and `only` to every page. The package's other exports, which each build one page or step, are deprecated.

Output is written to the `--content` directory as static HTML files. The API reference, state machine docs, event catalog, and data dictionaries update automatically as contracts change — rebuild after each build.

### A site's own content

A site built from the explorer, such as a developer portal, says what it is and who publishes it in `config.yaml`. Files it names are relative to `config.yaml`, and the build copies them into the site:

```yaml
name: AI Services
title: AI Services Developer Portal   # on the home page; "<name> Explorer" when omitted
tagline: APIs for the services Code for America runs for state benefits programs. **Try them in your browser.**
logo: logo.svg                 # in the header, in place of the Blueprint mark
organization:                  # in the footer; Code for America when omitted
  name: Code for America
  url: https://codeforamerica.org
pages: pages                   # a folder of the site's own pages
featured_links:                # under the tagline
  - label: Getting started
    href: pages/getting-started.html
  - label: Live transcription demo
    href: https://example.org/live-transcription
```

- **`tagline`** is a sentence or two of Markdown under the site's title. Without one, it's "Reference and tools for the *name* contracts."
- **`pages`** is a folder. Each Markdown page in it becomes an HTML page of the same name in the explorer's layout, titled by its first heading: links, code blocks and tables included. Anything else, an HTML page or an image, is used as it is. Link a page from `featured_links`.
- **`featured_heading`** puts a label before the featured links, such as "For state leadership". There's none by default.
- **`blueprint_pages: true`** adds the Blueprint's own pages for state leadership (executive summary, adoption model, architecture principles) under `authored/`. A site gets none of them otherwise.
- **`hide`** lists sections the site leaves out, such as `hide: [context-map]` for a developer portal. A hidden section isn't built, the home page has no card for it, and a link to it from another section shows as plain text, or is left out when it only points there, such as a "State machine →" badge. The names are the ones `--only` takes; a name that isn't a section fails the build. Hiding `scenarios` leaves the mock that Try it and the playground run on.

### Environments

A site switches between environments, as a developer portal switches between a sandbox and production. List each one in `config.yaml`, in the order the header's menu shows them. The first is the default, which the pages use until someone picks another and Scenarios always use, so list the one that runs entirely in the browser first:

```yaml
environments:
  # Everything in the browser: the mock in the page answers every call but
  # those routing.yaml sends to code of the site's own.
  - name: dev-browser
    env: ../environments/dev-browser.env
    routing: { type: mock, file: routing.yaml }
  # The mock in the page, signing in, with some calls sent out.
  - name: dev-browser-hybrid
    overlays: [../environments/dev-browser-hybrid.yaml]
    env: ../environments/dev-browser-hybrid.env
    routing: { type: mock, file: routing-hybrid.yaml }
    sign_in:
      client_id: my-portal
  # A server on this machine, such as the mock server (npm run mock:start).
  - name: dev-localhost
    env: ../environments/dev-localhost.env
    routing: { type: env }
  - name: production
    overlays: [../environments/production.yaml]
    env: ../environments/production.env
    routing: { type: env }
    sign_in:
      client_id: my-portal
```

Each environment is released from the build, as `blueprint-release` releases it:

- **`overlays`** names its overlay, which changes how callers sign in where that differs. One that signs in as the build does, like `dev-browser` here, has none.
- **`env`** names its env file, of `NAME=value` lines, as `blueprint-release --env-variables` takes: each API's address and any other `${VAR}` the contracts carry, as [Build and Release](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/architecture/build-and-release.md)'s OpenAPI Generation and Release describe. Release stops at a value it doesn't have, naming it. The file is written into the site, so it holds nothing secret.
- **`routing`** says where its calls go:
  - **`type: mock`:** the mock in the page answers them, acting as the gateway. `file` names a routing file, relative to `config.yaml`, that sends some operations elsewhere instead: to a real service, or to code of the site's own. With no `file`, the mock answers every call.
  - **`type: env`:** nothing is mocked. Each call goes to its API's address in the environment's release. In the browser that's a call from the site to that address, so the server has to allow it (CORS). The mock server does. When a published site calls `localhost`, Chrome asks the reader's permission first (Local Network Access).
- **`sign_in`** names the client it signs in as ([Signing in](#signing-in)).

For the addresses of the mock in the page, use paths with no host, `INTAKE_URL=/intake`: the page's mock takes calls at those paths. For `dev-localhost`, give the server's, `INTAKE_URL=http://localhost:1080/intake`.

```yaml
# routing-hybrid.yaml, in the mock server's routing format
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: aws-transcribe }
    handler: ./adapters/transcribe.js
```

A `handler` is a JavaScript module that exports a handler for each operation it answers, by operationId, as the mock server guide's [handlers](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/mock-server.md#handlers) describes. The build checks each routing file against the contracts and fails, listing each problem, when it's wrong. It then bundles the files with the modules they name, and whatever they import, into `site-routing.js`, which every page loads after the site's own script, since a page opened from disk can't import a module.

Build the site from the build, the contracts `blueprint-build` wrote, not a release:

```bash
blueprint-build --spec=blueprint.yaml --overlay=contracts/overlays --out=built
blueprint-build-explorer --spec=built --out=site --config=explorer
```

The reference pages show the first environment. With more than one, turning on Try it puts an environment menu in the page's header, beside sign-in; picking one reloads the page in it, with the build released for that environment in the browser, and its routing and sign-in: the release step of the Twelve-Factor App's build, release, run (https://12factor.net/build-release-run). Each environment keeps its own records and sign-in for the browser tab. Scenarios always run against the first; the playground runs in the one picked.

### Signing in

When the environment's contracts have a security scheme that says how to sign in (OAuth 2.0's implicit or authorization code flow, or OpenID Connect), the Try it panel has Sign in, and a call that requires it asks you to sign in before it's sent, as Swagger UI's Authorize does. Signing in opens the provider's page in a popup, which returns to the site's `sign-in-return.html`. The token is kept for the browser tab and sent with each call that requires it. Each environment names the client it signs in as with `sign_in`:

```yaml
    sign_in:
      client_id: my-portal
      scopes: [openid, profile]
```

An environment whose scheme is a header, such as the framework's default `X-Caller-Id`, has nothing to sign in to.

### A site's own script

Name a JavaScript file in `config.yaml`, relative to it, and every page loads it before the mock starts:

```yaml
script: portal.js
```

The script can send some APIs to real services by setting `BlueprintExplorer.routing`, in the mock server's routing format: a URL with `to`, or a `handler` function, such as one that adds the visitor's sign-in token. Every mock the explorer starts takes it, and with none, every call stays in the page.

```js
// portal.js
BlueprintExplorer.routing = [{
  operation: ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'],
  handler: async (request) => { /* add the token, then forward the call */ },
}];
```

On the API reference, an operation whose call leaves the page has a "Real service" tag beside Send.

The mock server guide's [routing section](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/mock-server.md#answering-in-a-page) shows a handler that forwards a call. A real service has to accept requests from the site's address (CORS).

#### Transcription session adapters

On the API reference, against the mock (the site's first environment), every adapter answers with its contract's example response, so each operation is one request and one response: a session's start returns with the session connecting, and nothing goes further. The Scenarios page shows the rest of the flow. In another environment, its routing answers the adapter, by the profile a session names.

An adapter is a module of routing handlers, named in an environment's routing file ([Environments](#environments)). The blueprint's harness site has one, [`packages/blueprint-harness/explorer/adapters/whisper.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/explorer/adapters/whisper.js), which transcribes in the page with Whisper, with no service or account: the whole adapter, to copy into a site and to write one for another service from. The framework offers it with the `whisper` profile in `communication-transcripts-config.yaml`, which a contract set has when its `blueprint.yaml` lists the `transcripts` capability, and a site routes to it:

```yaml
# routing.yaml, which dev-browser names: routing: { type: mock, file: routing.yaml }
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: whisper }
    handler: ./adapters/whisper.js
```

The library and models for Whisper come from jsDelivr and Hugging Face.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/CHANGELOG.md) for release history.

## Documentation

See the [Safety Net Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
