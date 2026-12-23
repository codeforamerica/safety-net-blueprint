# @codeforamerica/blueprint-explorer

> A site of a Blueprint contract set's contracts — reference, state machine diagrams, event catalog, data dictionaries — and a portal for trying them in the browser

[![npm version](https://img.shields.io/npm/v/@codeforamerica/blueprint-explorer.svg)](https://www.npmjs.com/package/@codeforamerica/blueprint-explorer)
[![license](https://img.shields.io/npm/l/@codeforamerica/blueprint-explorer.svg)](https://github.com/codeforamerica/safety-net-blueprint/blob/main/LICENSE)

> **Pre-release:** This package is at `0.x`. Until `1.0.0`, minor versions may include breaking changes. Pin your version if stability matters.

## Installation

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

## What It Does

The Explorer makes a website of a [contract set](../blueprint-core/docs/guides/contract-sets.md)'s contracts: [The Explorer](docs/concepts/explorer.md) says what's in it. It's a [contract package](../blueprint-core/docs/guides/contract-packages.md) itself: a set that lists it in its `devDependencies` gets the site in every build, made by the Explorer's generator once the build passes validation. Publish it on GitHub Pages or any static host.

Two more of its generators give every operation code samples, in its `x-codeSamples`: a curl command, and a call through the [generated TypeScript client](../blueprint-cli/docs/api-clients.md). Each value a caller fills in is written as an OpenAPI runtime expression, such as `{{$request.path.orderId}}`. The samples are in the built contracts, so other tools that show `x-codeSamples` show them too. To add a language, see [Adding code samples in a language](../blueprint-core/docs/guides/contract-packages.md#adding-code-samples-in-a-language).

The build's site is documentation only, the same for every environment. What runs the contracts — the mock, Try it, Scenarios and the playground — is added by `blueprint-portal`, which puts the site together with a release for each environment ([Environments](#environments)).

The site's sections are the tabs across the top of every page, and the tabs of each [domain](../blueprint-core/docs/concepts/domains.md)'s pages. The `hide` setting names them by the second column.

| Section | `hide` | What it shows |
|------|------|-------------|
| **Domains** | `context-map` | The home page: every domain and the calls and events between them, built from the contracts. Each domain has an overview, the first of its tabs, with what it is, its APIs, the scenarios that show them working, the domains it exchanges calls and events with, and the files it's made from |
| **APIs** | `api-reference` | Endpoint docs from the built OpenAPI specs: parameters, request and response schemas, status codes, and links to related state machine transitions. Each operation shows its code samples, a tab for each language. With Try it on, they're filled in from its form, and the call goes to the mock running in the page |
| **Data dictionary** | `data-dictionaries` | Each field of the writable schemas: its name, type, policy citations and data classification |
| **Events** | `event-catalog` | Every event a domain sends, with its sender, what it carries, and who listens for it |
| **State machines** | `state-machine-docs` | Each resource's states, transitions, guard conditions, actor restrictions and event subscriptions |
| **Rules** | `rules-docs` | Each ruleset's graph, and a call that evaluates it through the generated TypeScript client, filled in with an example's inputs and showing the outputs they give. It's worked out in the page, with no request to the service. With Try it on, the inputs can be edited in the call |
| **Annotations** and **Registries** | `annotations-explorer` | Each domain's [annotations](../blueprint-core/docs/concepts/contract-metadata.md), the notes attached to its contracts, and each [registry](../blueprint-core/docs/getting-started/glossary.md#registry)'s entries, with where they're cited |
| **Scenarios** | `scenarios` | In a portal: the Arazzo scenarios, played a step at a time against the mock server running in the browser. Works served or opened from disk. The mock's files go in the portal's `mock/`, shared by every page that runs it, and the records you make carry from page to page within a browser tab. Reloading a page starts again from the sample records. Set `first_tour` in the settings to choose the scenario it opens with |
| **Playground** | `playground` | In a portal: the demos the set's packages offer ([Playground](#playground)) |
| **Docs** | `docs` | The docs of every package in the set, by section. A domain's own doc also opens from its Docs tab |

A site with one domain opens on that domain, and has no Domains, APIs, Data dictionary or Events tab across the top: its domain's own tabs show the same.

Each API reference page with operations, and each ruleset's page, has a **Try it** switch at the top. Off, the page is the reference. On, each operation becomes its request, with Send and the response, and the Activity pane docks beside the page, or along the bottom of a narrow window. Its code samples are filled in as you fill in the form: an optional parameter left empty drops out, the body is edited in the code, and the curl sample includes the caller header, or `$ACCESS_TOKEN` where the call goes to a service that needs sign-in. On a ruleset's page, which runs no mock, the inputs become editable and nothing docks. Under a response, a line says how many events the call set off and opens Activity at that request. Activity logs each request Try it sends, with its response and the events it set off; it's read-only. Clear empties the log. The records carry over from page to page in the browser tab, and a reload puts back the sample records. The switch stays on or off for the tab.

On the API reference, in the site's first environment, every [adapter](../blueprint-core/docs/concepts/adapters.md) — the operations something outside the contracts answers, such as a transcription service — answers with its contract's example response, whatever the environment's routing says. Each operation is one request and one response: a transcription session's start returns with the session connecting, and nothing goes further. The Scenarios page shows the rest of the flow. In any other environment, its routing answers the adapter.

The Scenarios page runs a mock of its own, so running a scenario never touches what you made with Try it. Picking a scenario, or Start over, starts it on a fresh mock with the sample records.

### Playground

The playground is where you try the packages' demos, live in the browser, to see what the contracts do as they're used. A package offers demos under its `./demos` export: apps that show what its contracts do, each with an id, a title, a sentence on what it is, and `mount(element, given)`, which draws it and returns how to take it down. The Explorer doesn't depend on what a demo does. Each package's demos get a page, `playground/DOMAIN.html`, and its domain's overview links to it.

A demo is given what any app takes from where it's deployed, so it works the same against a real server:

- **`fetch`:** what it sends calls with. In the playground, calls go to the mock in the page, in the environment picked in the header. Each call that changes something is logged in Activity, and a call that needs the visitor signed in asks them to sign in first, as on the API reference pages.
- **`apis`:** where each domain's API is, by domain, such as `{ transcription: 'http://…/transcription' }`.
- **`contracts`:** the set's contracts as released for that environment, as core's artifact, which `extract` reads.
- **`settings`:** the set's settings for the package, under `packages` in its `blueprint.yaml`, checked against the package's `settingsSchema`. A setting the schema says is a `uri-reference`, with a relative path, is a file beside the set's `blueprint.yaml`: the site's build copies it, and the demo gets it as a `data:` URL, since a page opened from disk can't fetch a file beside it.

The page also fires timers, as a deployment's scheduler would. It listens for the platform's events on `streamEvents`, and when a [timer](../blueprint-core/docs/concepts/timers.md) the contracts asked for is due, it publishes the timer's callback event with `publishEvent`. That's what closes a transcript left idle, for example. Beside each page are the scenarios about its domain, to see it step by step. Activity is behind a switch, closed until asked for: the same log as the API reference's.

For a demo to start from, see the transcription package's conversation demo, in its [README](../transcription/README.md#whats-included).

## Usage

List the Explorer in the set's `devDependencies`, so it's the set's own tool and nobody who uses the set gets it, and give its settings under `packages` in the set's `blueprint.yaml`:

```yaml
# blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    name: Orders
```

Then every build has the site, in `dist/@codeforamerica/blueprint-explorer/`:

```bash
blueprint-build --spec=blueprint.yaml --out=build
```

Validation checks the settings against the `settingsSchema` in the Explorer's [`blueprint.yaml`](blueprint.yaml), which says what each one may be. All are optional.

### A site's own content

A site, such as a developer portal, says what it is and who publishes it in its settings. Files they name are relative to the set's `blueprint.yaml`, and the build copies them into the site:

```yaml
name: Orders
title: Orders Developer Portal    # on the home page; "<name> Explorer" when omitted
tagline: APIs for placing and tracking orders. **Try them in your browser.**
logo: logo.svg                    # in the header, in place of the Blueprint mark
colors:                           # Code for America's when omitted
  primary: '#1d4f91'
  secondary: '#00718f'
organization:                     # in the footer; Code for America when omitted
  name: Example Co.
  url: https://example.com
pages: pages                      # a folder of the site's own pages
featured_heading: Start here
featured_links:                   # under the tagline
  - label: Getting started
    href: pages/getting-started.html
  - label: Live demo
    href: https://example.com/demo
annotations: [reason, policy]     # the annotation fields to show; all when omitted
```

- **`name`** is the project's name: in the bar across the top of every page, the footer, and the default title. Without `title`, the home page's title is "*name* Explorer".
- **`tagline`** is a sentence or two of Markdown under the site's title. Without one, it's "Reference and tools for the *name* contracts."
- **`colors`** are named as the [U.S. Web Design System](https://designsystem.digital.gov/design-tokens/color/theme-tokens/) names a theme's colors: `primary` for the header and headings, `secondary` for links and buttons, `accent-cool` and `accent-warm` beside them, `base` for text and the page, and `info`, `success`, `warning`, `error` and `emergency` for what each says, such as an environment's `notice`. Each is a hex color. Some have lighter versions, such as `secondary-light`; one not given is worked out from its color. The settings schema lists every name.
- **`pages`** is a folder. Each Markdown page in it becomes an HTML page of the same name in the Explorer's layout, titled by its first heading: links, code blocks and tables included. Anything else, an HTML page or an image, is used as it is. Link a page from `featured_links`.
- **`featured_heading`** puts a label before the featured links. There's none by default.
- **`annotations`** lists the annotation fields the site shows, in the data dictionary and on the Annotations and Registries pages. Without it, every field is shown. Use it to leave out internal fields your readers don't need.
- **`blueprint_pages: true`** adds three pages written for government benefits programs, the Safety Net Blueprint's executive summary, adoption model and architecture principles, under `authored/`. A site gets none of them otherwise.
- **`hide`** lists sections the site leaves out, by their names in the [sections table](#what-it-does), such as `hide: [context-map]` for a developer portal. A hidden section isn't built, the home page has no card for it, and a link to it from another section shows as plain text, or is left out when it only points there, such as a "State machine →" badge. A name that isn't a section fails validation. In a portal, hiding `scenarios` keeps the mock that Try it and the playground run on.

### Environments

A portal switches between environments, as a developer portal switches between a sandbox and production. It's the build's site put together with releases, one for each environment, by `blueprint-portal`:

```bash
blueprint-build --spec=blueprint.yaml --out=build
blueprint-release --spec=build --out=release \
  --environment=environments/dev-browser --environment=environments/production
blueprint-portal --build=build --release=release/dev-browser --release=release/production --out=portal
```

`blueprint-portal` replaces whatever is in its `--out` folder.

The releases are in the order the header's menu shows them. The first is the default, which the pages use until someone picks another and Scenarios always use, so give the one that runs entirely in the browser first. `blueprint-portal` refuses a release of another build, by the build's digest in its manifest.

Everything about an environment comes from its release, so from its folder (see [Build and Release](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-core/docs/concepts/build-and-release.md#7-release)):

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
notice:
  type: warning
  label: Sandbox
  text: Fictional data only.
```

- **`mock`** says whether the page runs the mock:
  - **`true`:** the mock in the page answers every call the page makes, except what the release's routing sends elsewhere: to a real service, or to code of the site's own. With no routing, the mock answers every call.
  - **`false`:** nothing is mocked. Each call goes to its API's address in the release. In the browser that's a call from the site to that address, so the server has to allow it (CORS). The mock server does. When a published site calls `localhost`, Chrome asks the reader's permission first (Local Network Access).
- **`oauth`** names the OAuth client it signs in as ([Signing in](#signing-in)).
- **`notice`** puts a strip across the top of every page while this environment is the one picked, saying what it's for. `type` is `info` (the default), `warning`, such as a sandbox, or `emergency`, such as an outage, and its colors are that type's from the site's `colors`. `label` is a word or two before the `text`, which is Markdown.

An environment without `portal.yaml` runs the mock, with no sign-in.

For the addresses of the mock in the page, use paths with no host, `ORDERS_URL=/orders`: the page's mock takes calls at those paths. For a server on this machine, give its address, `ORDERS_URL=http://localhost:1080/orders`.

An environment's `routing.yaml` sends calls elsewhere. The harness's `dev-browser-hybrid`, for example, answers a transcription adapter's operations with a module of its own:

```yaml
# environments/dev-browser-hybrid/routing.yaml, in the mock server's routing format
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: fake-secured }
    handler: ../../adapters/fake-secured.js
```

A `handler` is a JavaScript module that exports a handler for each operation it answers, by operationId, as the mock server guide's [handlers](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/docs/mock-server.md#handlers) describes. The release checks the routing against its contracts and bundles each module it names, with what it imports, into its `config/adapters/`. `blueprint-portal` checks it again and bundles it into the environment's script, since a page opened from disk can't import a module. An environment's routing and adapters are for the runtime that environment runs in: an adapter written for a page belongs to an environment that runs in one. The npm packages an adapter imports stay imports in the release: `blueprint-portal` bundles them for the browser, and for the mock server they're installed where it runs.

The portal holds `environments.js`, the list of environments, and `environments/NAME.js` for each: its contracts as released, its routing and its settings. Every page loads the list, as a single-page app loads its configuration for the deployment it's in, and the page loads the picked environment's script. With more than one, turning on Try it puts an environment menu in the page's header, beside sign-in; picking one reloads the page in it. Each environment keeps its own records and sign-in for the browser tab. Scenarios always run against the first; the playground runs in the one picked.

### Signing in

When the environment's contracts have a security scheme that says how to sign in (OAuth 2.0's implicit or authorization code flow, or OpenID Connect), the Try it panel has Sign in, and a call that requires it asks you to sign in before it's sent, as Swagger UI's Authorize does. Signing in opens the provider's page in a popup, which returns to the portal's `sign-in-return.html`. The token is kept for the browser tab and sent with each call that requires it. Each environment names the client it signs in as with `oauth`, in its `portal.yaml`:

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

The script can send some APIs to real services by setting `BlueprintExplorer.routing`, in the mock server's routing format: a URL with `to`, or a `handler` function, such as one that adds the visitor's sign-in token. Every mock the Explorer starts takes it, and with none, every call stays in the page.

```js
// portal.js
BlueprintExplorer.routing = [{
  operation: ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'],
  handler: async (request) => { /* add the token, then forward the call */ },
}];
```

On the API reference, an operation whose call leaves the page has a "Real service" tag beside Send.

The mock server guide's [routing section](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-mock-server/docs/mock-server.md#answering-in-a-page) shows a handler that forwards a call. A real service has to accept requests from the site's address (CORS).

For an adapter to start from, which transcribes in the page, see the transcription package's [Where each part runs](../transcription/docs/transcription.md#where-each-part-runs-routing).

## Changelog

See [CHANGELOG.md](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/blueprint-explorer/CHANGELOG.md) for release history.

## Documentation

See the [Blueprint documentation](../blueprint-core/docs/getting-started/what-is-the-blueprint.md) for full guides and reference.

## License

[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/)
