# @codeforamerica/blueprint-explorer

> A site of a Blueprint contract set's contracts — reference, state machine diagrams, event catalog, data dictionaries — and a portal that tries them in the browser

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-explorer.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-explorer)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-explorer.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

## What It Does

The explorer is a contract package. A set that lists it in its `devDependencies` gets a static site of its contracts in every build, made by the explorer's generator once the build passes validation. Publish it on GitHub Pages or any static host. Two more of its generators give every operation code samples, in its `x-codeSamples`: a curl command and a call through the generated TypeScript client, with each value a caller fills in written as an OpenAPI runtime expression, such as `{{$request.path.applicationId}}`. They're in the built contracts, so other tools that show `x-codeSamples` show them too. To add a language, see [Adding code samples in a language](../../docs/guides/contract-packages.md#adding-code-samples-in-a-language).

The build's site is the documentation alone, the same for every environment. What runs the contracts, the mock, Try it, Scenarios and the playground, is added by `blueprint-portal`, which puts the site together with releases ([Environments](#environments)).

| Tool | Description |
|------|-------------|
| **API Reference** | Endpoint docs derived from built OpenAPI specs — parameters, request/response schemas, status codes, and links to related state machine transitions. Each operation shows its code samples, a tab for each language, and with Try it on, fills them in from its form and sends the call to the mock running in the page |
| **Rules Docs** | Each ruleset's graph, and the call that evaluates it with the generated TypeScript client, with no request to the service, its inputs an example's and the outputs they give. With Try it on, the inputs are edited in the call |
| **State Machine Docs** | Full state machine reference — states, transitions, guard conditions, actor restrictions, and event subscriptions per resource |
| **Event Catalog** | Cross-domain event index — every emitted event with its publisher, payload schema, and known subscribers |
| **Data Dictionaries** | Field-level reference derived from writable schemas — field names, types, policy citations, and data classifications |
| **Context Map** | The home page: every context and the calls and events between them, built from the contracts. Each context has an overview, the first of its tabs, with what it is, its APIs, the scenarios that show them working, the contexts it exchanges calls and events with, and the files it's made from |
| **Scenarios** | In a portal: the Arazzo scenarios, played a step at a time against the mock server running in the browser, built from the contracts. Works served or opened from disk. The mock's files go in the portal's `mock/`, shared by every page that runs it, and the records you make carry from page to page within a browser tab. Reloading a page starts again from the sample records. Set `first_tour` in its settings to choose the scenario it opens with |

Each operation on an API reference page has a **Try it** button, where its request is, as Swagger UI and Redocly put it, and each ruleset's page has a Try it switch at the top. They work like a browser's developer tools. Off, the page is the reference. On, each operation becomes its request, with Send and the response, and the Activity pane docks beside the page, or along the bottom of a narrow window. Its code samples are filled in as you fill in the form: an optional parameter left empty drops out, the body is edited in the code, and curl gets who's calling, and `$ACCESS_TOKEN` where the call goes to a service that needs sign-in. On a ruleset's page, which runs no mock, the inputs become editable and nothing docks. Under a response, a line says how many events the call set off and opens Activity at that request. Activity logs each request Try it sends, with its response and the events it set off: a record of what happened, with nothing to do in it but read it. Clear empties the log. The records carry over from page to page in the browser tab, and a reload puts back the sample records. Try it stays on for the tab, until Activity's Close turns it off.

The Scenarios page runs a mock of its own, so running a scenario never touches what you made with Try it. Picking a scenario, or Start over, starts it on a fresh mock with the sample records.

### Components

A context whose package ships web components ([Package Components](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/architecture/package-components.md)) has a Components tab: each component on its own, as Storybook's docs pages show one. Its attributes and events come from the package's Custom Elements Manifest, and each of its stories, in Component Story Format, runs live on the page's own mock, in the environment picked, with Show code under it. In a portal given the set's clients (`--clients`), the stories run; without them, each shows its code alone.

### Playground

The playground is where a designer tries what the contracts can do, as it's used in a moment of a service, live in the browser. A site turns on each moment in its settings, and the home page gets a Playground card. The first moment is a conversation: two people talk or type, and the conversation is kept as a transcript.

```yaml
playground:
  moments:
    conversation:
      title: The interview          # optional; "A conversation" by default
      description: A caseworker interviews someone applying for benefits.   # optional; none by default
      spoken: 7a1e0c2d-0000-4000-8000-0000000000b1   # a transcription profile the site's routing transcribes
      typed: 7a1e0c2d-0000-4000-8000-0000000000b3    # a profile with no service
      sample: samples/conversation.m4a               # optional audio, relative to blueprint.yaml
```

- **Spoken:** the person picks the site's sample conversation, when it has one; their microphone, in the room; their microphone and a call's tab, on a call, each on a channel of its own (Chrome and Edge share a tab's sound); or an audio file. Then they start, and watch lines arrive, with the line still being heard in grey. It runs the mock in the page, in the environment picked in the header, so the session's adapter is whatever that environment's routing names: the harness's Whisper adapter under dev-browser, or a real service's adapter in another.
- **Typed:** a message box for each speaker the contracts' `Speaker` schema lists, each message added to the transcript as it's sent.
- **Pause** and **Resume**, the contracts' own commands, take the conversation off the record and back on it, and the transcript marks the stretch. The status line names each state and says what it means, from its description in the contracts.
- **The profile** the conversation runs under is shown, and its quiet-time limit can be changed before starting, through the profiles API. The page plays the timer service, so a quiet conversation closes itself when the limit runs out.
- **Things to notice:** a list beside the conversation, each item opening to when you'd see it and how to try it, with links to the scenarios that show it step by step.
- **The top bar** has the environment picker and Sign in, as every page does. A call that needs the visitor signed in, such as a service's credentials request, asks first. Under the first environment, the mock, nothing asks.
- **Activity** is behind a switch, closed until asked for: the same log as the API reference's.

Either profile can be left out, and the moment offers only the other. The build fails, saying why, when a profile isn't in the contracts or an operation the conversation calls isn't. Where each operation is served, each object's actions and who can speak all come from the contracts. The reference pages of the APIs in the conversation's context (the one its transcripts' API declares, `transcription` from the transcription package) link to the moment.

## Usage

List the explorer in the set's `devDependencies`, so it's the set's own tool and nobody who uses the set gets it, and give its settings under `packages` in the set's `blueprint.yaml`:

```yaml
# blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    name: Permits
```

Then every build has the site, in `dist/@codeforamerica/blueprint-explorer/`:

```bash
blueprint-build --spec=blueprint.yaml --out=build
```

Validation checks the settings against [`contracts/schemas/explorer-settings.yaml`](contracts/schemas/explorer-settings.yaml), which says what each one may be. All are optional.

### A site's own content

A site, such as a developer portal, says what it is and who publishes it in its settings. Files they name are relative to the set's `blueprint.yaml`, and the build copies them into the site:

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
- **`colors`** are the site's colors, named as the U.S. Web Design System names a theme's: `primary` for the header and headings, `secondary` for links and buttons, `accent-cool` and `accent-warm`, `base` for text, and `info`, `success`, `warning`, `error` and `emergency`, some with lighter versions such as `secondary-lighter`. Each is a hex color and defaults to Code for America's; a lighter version a site doesn't give is worked out from its color. With `logo`, they're how a site looks like its own.
- **`hide`** lists sections the site leaves out, such as `hide: [context-map]` for a developer portal. A hidden section isn't built, the home page has no card for it, and a link to it from another section shows as plain text, or is left out when it only points there, such as a "State machine →" badge. A name that isn't a section fails validation. In a portal, hiding `scenarios` leaves the mock that Try it and the playground run on.

### Environments

A portal switches between environments, as a developer portal switches between a sandbox and production. It's the build's site put together with releases, one for each environment, by `blueprint-portal`:

```bash
blueprint-build --spec=blueprint.yaml --out=build
blueprint-release --spec=build --out=release \
  --environment=environments/dev-browser --environment=environments/production
blueprint-portal --build=build --release=release/dev-browser --release=release/production --out=portal
```

The releases are in the order the header's menu shows them. The first is the default, which the pages use until someone picks another and Scenarios always use, so give the one that runs entirely in the browser first. `blueprint-portal` refuses a release of another build, by the build's digest in its manifest.

Everything about an environment comes from its release, so from its folder (see [Build and Release](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/architecture/build-and-release.md#7-release)):

```
environments/production/
  .env            each API's address and any other ${VAR}: applied by the release
  sign-in.yaml    how callers sign in, where that differs: applied by the release
  routing.yaml    where calls go, with the adapters it names: carried by the release
  portal.yaml     the portal's settings for this environment: carried by the release
```

`portal.yaml` is checked against [`contracts/schemas/portal-settings.yaml`](contracts/schemas/portal-settings.yaml):

```yaml
mock: true          # the default
oauth:
  client_id: my-portal
```

- **`mock`** says whether the page runs the mock, as Stoplight Elements offers a mock server beside the real ones:
  - **`true`:** the mock in the page answers calls, acting as the gateway, except what the release's routing sends elsewhere: to a real service, or to code of the site's own. With no routing, the mock answers every call.
  - **`false`:** nothing is mocked. Each call goes to its API's address in the release. In the browser that's a call from the site to that address, so the server has to allow it (CORS). The mock server does. When a published site calls `localhost`, Chrome asks the reader's permission first (Local Network Access).
- **`oauth`** names the OAuth client it signs in as, as Swagger UI's `initOAuth` does ([Signing in](#signing-in)).
- **`notice`** is a strip across the top of every page while the environment is the one picked, saying what it's for, as GOV.UK's phase banner says a service is in alpha: a `type`, `info`, `warning` or `emergency`, as the U.S. Web Design System's alerts are, which picks its colors; an optional `label`, such as Sandbox; and its `text`, in Markdown.

```yaml
notice:
  type: warning
  label: Sandbox
  text: Fictional data only.
```

An environment without `portal.yaml` runs the mock, with no sign-in.

For the addresses of the mock in the page, use paths with no host, `INTAKE_URL=/intake`: the page's mock takes calls at those paths. For `dev-localhost`, give the server's, `INTAKE_URL=http://localhost:1080/intake`.

```yaml
# environments/dev-browser-hybrid/routing.yaml, in the mock server's routing format
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: aws-transcribe }
    handler: ../../adapters/transcribe.js
```

A `handler` is a JavaScript module that exports a handler for each operation it answers, by operationId, as the mock server guide's [handlers](https://github.com/codeforamerica/safety-net-blueprint/blob/main/docs/guides/mock-server.md#handlers) describes. The release checks the routing against its contracts and bundles each module it names, with what it imports, into its `config/adapters/`. `blueprint-portal` checks it again and bundles it into the environment's script, since a page opened from disk can't import a module. An environment's routing and adapters are for the runtime that environment runs in: an adapter written for a page belongs to an environment that runs in one. The npm packages an adapter imports stay imports in the release: `blueprint-portal` bundles them for the browser, and for the mock server they're installed where it runs.

The portal holds `environments.js`, the list of environments, and `environments/NAME.js` for each: its contracts as released, its routing and its settings. Every page loads the list, as a single-page app loads its configuration for the deployment it's in, and the page loads the picked environment's script. With more than one, the top bar of every page has an environment menu, as a developer portal keeps its environment in its header; picking one reloads the page in it. Beside it is who's signed in, when the picked environment's calls need it ([Signing in](#signing-in)), and across the top of the page its notice, if it has one. Each environment keeps its own records and sign-in for the browser tab. Scenarios always run against the first; the playground runs in the one picked.

### Signing in

When the environment's contracts have a security scheme that says how to sign in (OAuth 2.0's implicit or authorization code flow, or OpenID Connect), and its `portal.yaml` names a client, the top bar of every page has Sign in beside the environment, and a call that requires it asks you to sign in before it's sent, as Swagger UI's Authorize does. Signing in opens the provider's page in a popup, which returns to the portal's `sign-in-return.html`. The token is kept for the browser tab and sent with each call that requires it. Each environment names the client it signs in as with `oauth`, in its `portal.yaml`:

```yaml
oauth:
  client_id: my-portal
  scopes: [openid, profile]       # optional; with OpenID Connect, openid is always asked for
  parameters: { audience: api }   # optional; more query parameters for the sign-in page
```

Where the provider is can differ by environment, so give it in the environment's overlay with a variable from its `.env`, as the harness's `dev-browser-hybrid` does with `authorizationUrl: ${SIGN_IN_URL}`.

An environment whose scheme is a header, such as the framework's default `X-Caller-Id`, has nothing to sign in to.

### A site's own script

Name a JavaScript file in the settings, relative to the set's `blueprint.yaml`, and every page loads it before the mock starts:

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

An adapter is a module of routing handlers, named in an environment's routing file ([Environments](#environments)). The blueprint's harness has one, [`packages/blueprint-harness/adapters/whisper.js`](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-harness/adapters/whisper.js), which transcribes in the page with Whisper, with no service or account: the whole adapter, to copy into a site and to write one for another service from. The transcription package offers it with the `whisper` profile in `transcription-transcripts-config.yaml`, which a contract set has when it depends on that package, and a site routes to it:

```yaml
# environments/dev-browser/routing.yaml
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: whisper }
    handler: ../../adapters/whisper.js
```

The library and models for Whisper come from jsDelivr and Hugging Face.

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/CHANGELOG.md) for release history.

## Documentation

See the [Safety Net Blueprint documentation](https://github.com/codeforamerica/safety-net-blueprint) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
