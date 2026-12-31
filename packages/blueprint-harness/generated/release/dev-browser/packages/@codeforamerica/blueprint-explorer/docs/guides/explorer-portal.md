---
description: "Put the Explorer's site together with a release for each environment, so the contracts run in the page: blueprint-portal, portal.yaml, sign-in, routing, the playground and packages' demos."
---

# Explorer Portal

A portal is the [Explorer](../concepts/explorer.md)'s site put together with a
[release](../../../blueprint-core/docs/getting-started/glossary.md#release) for
each [environment](../../../blueprint-core/docs/getting-started/glossary.md#environment)
(each place the system runs), so the contracts run in the page. It switches
between environments, as a developer portal switches between a sandbox and
production. It adds what runs the contracts: the mock, Try it, Scenarios and
the playground. For the site's own settings, see
[Explorer Settings](explorer-settings.md).

## `blueprint-portal`

`blueprint-portal` comes with the Explorer package. It takes a build, from
`blueprint-build`, of a set that uses the Explorer, and one or more releases
of that build, from `blueprint-release`:

```bash
npx blueprint-build --spec=blueprint.yaml --out=build
npx blueprint-release --spec=build --out=release \
  --environment=environments/dev-browser --environment=environments/production
npx blueprint-portal --build=build --release=release/dev-browser --release=release/production --out=portal
```

- **`--build`** is the build.
- **`--release`** is a release of that build. It's repeatable: the releases
  are in the order the header's menu shows them. The first is the default,
  which the pages use until someone picks another and Scenarios always use,
  so give the one that runs entirely in the browser first.
- **`--out`** is where the portal goes. `blueprint-portal` replaces whatever
  is in it.

`blueprint-portal` refuses a release of another build, by the build's digest
in its manifest. `blueprint-portal --help` lists the options.

## Trying the contracts

On each API reference page, every operation is ready to send: its docs on the
left, and beside them a form with its parameters, its headers, such as the
caller's, its body, its code samples and Send. The code samples are filled in
as you fill in the form: an optional parameter left empty drops out, the body
is the one in the form, and the curl sample includes the caller header, or
`$ACCESS_TOKEN` where the call goes to a service that needs sign-in. What came
back shows at the top of the operation's responses. The records you make carry
over from page to page in the browser tab, and a reload puts back the sample
records.

Beside a sent request's status, a link opens the **Activity** pane over the
page, at that request; it says how many events the call set off, when it set
any. Activity logs each request sent, with its response and the events it set
off. It's read-only, Clear empties it, and closing it leaves the page as it
was.

On the API reference, in the site's first environment, every
[adapter](../../../blueprint-core/docs/concepts/adapters.md) — the operations
something outside the contracts answers, such as a transcription service —
answers with its contract's example response, whatever the environment's
routing says. Each operation is one request and one response: a transcription
session's start returns with the session connecting, and nothing goes further.
The Scenarios page shows the rest of the flow. In any other environment, its
routing answers the adapter.

### Scenarios

The Scenarios page plays the Arazzo
[scenarios](../../../blueprint-core/docs/concepts/scenarios.md) a step at a
time against the mock server running in the browser. It works served or
opened from disk. The mock's files go in the portal's `mock/`, shared by every
page that runs it.

The Scenarios page runs a mock of its own, so running a scenario never touches
what you made with Try it. Picking a scenario, or Start over, starts it on a
fresh mock with the sample records.

## Environments

Everything about an environment comes from its release, so from its folder
(see [Build and Release](../../../blueprint-core/docs/concepts/build-and-release.md#7-release)):

```
environments/production/
  .env            each API's address and any other ${VAR}: applied by the release
  sign-in.yaml    how callers sign in, where that differs: applied by the release
  routing.yaml    where calls go, with the adapters it names: carried by the release
  portal.yaml     the portal's settings for this environment: carried by the release
```

For the addresses of the mock in the page, use paths with no host,
`ORDERS_URL=/orders`: the page's mock takes calls at those paths. For a server
on this machine, give its address, `ORDERS_URL=http://localhost:1080/orders`.

The portal holds `environments.js`, the list of environments, and
`environments/NAME.js` for each: its contracts as released, its routing and
its settings. Every page loads the list, as a single-page app loads its
configuration for the deployment it's in, and the page loads the picked
environment's script. With more than one, the page's header has an
environment menu, beside sign-in; picking one reloads the page in it. Each environment keeps its own records and sign-in for the
browser tab. Scenarios always run against the first; the playground runs in
the one picked.

### `portal.yaml`

An environment's `portal.yaml` is checked against
[`contracts/schemas/portal-settings.yaml`](../../contracts/schemas/portal-settings.yaml):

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
  - **`true`:** the mock in the page answers every call the page makes,
    except what the release's routing sends elsewhere: to a real service, or
    to code of the site's own. With no routing, the mock answers every call.
  - **`false`:** nothing is mocked. Each call goes to its API's address in the
    release. In the browser that's a call from the site to that address, so
    the server has to allow it (CORS). The mock server does. When a published
    site calls `localhost`, Chrome asks the reader's permission first (Local
    Network Access).
- **`oauth`** names the OAuth client it signs in as ([Signing in](#signing-in)).
- **`notice`** puts a strip across the top of every page while this
  environment is the one picked, saying what it's for. `type` is `info` (the
  default), `warning`, such as a sandbox, or `emergency`, such as an outage,
  and its colors are that type's from the site's
  [`colors`](explorer-settings.md#a-sites-own-content). `label` is a word or two
  before the `text`, which is Markdown.

An environment without `portal.yaml` runs the mock, with no sign-in.

### Routing

An environment's `routing.yaml` sends calls elsewhere, in the mock server's
[routing](../../../blueprint-core/docs/concepts/routing.md) format. This
`dev-browser-hybrid` environment, for example, answers a transcription
adapter's operations with a module of its own:

```yaml
# environments/dev-browser-hybrid/routing.yaml
routing:
  - operation: [startStream, pauseStream, stopStream, requestCredentials]
    match: { provider: fake-secured }
    handler: ../../adapters/fake-secured.js
```

A `handler` is a JavaScript module that exports a handler for each operation
it answers, by operationId, as the mock server guide's
[handlers](../../../blueprint-mock-server/docs/mock-server.md#handlers)
describes. The release checks the routing against its contracts and bundles
each module it names, with what it imports, into its `config/adapters/`.
`blueprint-portal` checks it again and bundles it into the environment's
script, since a page opened from disk can't import a module. An environment's
routing and adapters are for the runtime that environment runs in: an adapter
written for a page belongs to an environment that runs in one. The npm
packages an adapter imports stay imports in the release: `blueprint-portal`
bundles them for the browser, and for the mock server they're installed where
it runs.

A site can also route calls from a script of its own, for every environment:
see [A site's own script](explorer-settings.md#a-sites-own-script).

## Signing in

When the environment's contracts have a security scheme that says how to sign
in (OAuth 2.0's implicit or authorization code flow, or OpenID Connect), the
Try it panel has Sign in, and a call that requires it asks you to sign in
before it's sent, as Swagger UI's Authorize does. Signing in opens the
provider's page in a popup, which returns to the portal's
`sign-in-return.html`, and that page hands what the provider sent only to the
portal's own pages ([why](../decisions/explorer-portal-0001-sign-in-hands-a-code-only-to-its-own-site.md)). The token is kept for the browser tab and sent with
each call that requires it. Signing in needs the portal served over `https`,
or from `localhost` while testing: providers send people back only to
addresses registered with them, and not to a page opened from disk. Each environment names the client it signs in as
with `oauth`, in its `portal.yaml`:

```yaml
oauth:
  client_id: my-portal
  scopes: [openid, profile]       # optional; with OpenID Connect, openid is always asked for
  parameters: { audience: api }   # optional; more query parameters for the sign-in page
```

Where the provider is can differ by environment, so give it in the
environment's overlay with a variable from its `.env`, such as
`authorizationUrl: ${SIGN_IN_URL}`.

An environment whose scheme is a header, such as the framework's default
`X-Caller-Id`, has nothing to sign in to.

## Playground

The playground is where you try the packages'
[demos](../../../blueprint-core/docs/getting-started/glossary.md#demo), live in
the browser, to see what the contracts do as they're used. Each package's
demos get a page, `playground/DOMAIN.html`, and its domain's overview links to
it.

The page also fires timers, as a deployment's scheduler would. It listens for
the platform's events on `streamEvents`, and when a
[timer](../../../blueprint-core/docs/concepts/timers.md) the contracts asked
for is due, it publishes the timer's callback event with `publishEvent`.
That's what closes a transcript left idle, for example. Beside each page are
the scenarios about its domain, to see it step by step. Activity is behind a
switch, closed until asked for: the same log as the API reference's.

### Demos: the `./demos` export

A contract package offers demos under its `./demos` export: apps that show
what its contracts do. The Explorer doesn't depend on what a demo does. To
offer them:

1. Export a module as `./demos` in the package's `package.json`, and list its
   folder in `files`, so npm publishes it:

   ```json
   {
     "files": ["blueprint.yaml", "contracts/", "demos/", "docs/"],
     "exports": {
       "./demos": "./demos/index.js",
       "./package.json": "./package.json"
     }
   }
   ```

2. Have the module export `demos`, a list. Each demo has an `id`, a `title`, a
   `description`, a sentence on what it is, and `mount(element, given)`, which
   draws it in the element. Leaving the page ends it:

   ```js
   // demos/index.js
   import { mountOrderForm } from './order-form.js';

   export const demos = [
     {
       id: 'order-form',
       title: 'Placing an order',
       description: 'Fill in an order and follow it as it ships.',
       mount: mountOrderForm,
     },
   ];
   ```

The playground finds a package's demos where the set is installed, and gives
them a page when the package has a domain in the set. It bundles the module,
with what it imports, into one script for the page, since a page opened from
disk can't import a module beside it.

A demo is given what any app takes from where it's deployed, so it works the
same against a real server:

- **`fetch`:** what it sends calls with. In the playground, calls go to the
  mock in the page, in the environment picked in the header. Each call that
  changes something is logged in Activity, and a call that needs the visitor
  signed in asks them to sign in first, as on the API reference pages.
- **`apis`:** where each domain's API is, by domain, such as
  `{ transcription: 'http://…/transcription' }`.
- **`contracts`:** the set's contracts as released for that environment, as
  core's artifact, which `extract` reads.
- **`settings`:** the set's settings for the package, under `packages` in its
  `blueprint.yaml`, checked against the package's `settingsSchema` (see
  [Taking settings](../../../blueprint-core/docs/guides/contract-packages.md#taking-settings)).
  A setting the schema says is a `uri-reference`, with a relative path, is a
  file beside the set's `blueprint.yaml`: the site's build copies it, and the
  demo gets it as a `data:` URL, since a page opened from disk can't fetch a
  file beside it.

For a demo to start from, see the transcription package's conversation demo,
in its [README](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/README.md#whats-included).

## Key design decisions

| # | Decision | Summary |
|---|---|---|
| 1 | [Sign-in hands a code only to its own site](../decisions/explorer-portal-0001-sign-in-hands-a-code-only-to-its-own-site.md) | The sign-in return page hands what the provider sent only to a page of its own site; to anything else, such as a copy opened from disk, it will show the code to paste. |
| 2 | [A package brings its own demos](../decisions/explorer-portal-0002-a-package-brings-its-own-demos.md) | A package exports its demos; the portal gives each an element to draw in and what an app takes from where it's deployed, and knows nothing else about it. |
| 3 | [The portal is organized by domain](../decisions/explorer-portal-0003-the-portal-is-organized-by-domain.md) | A home page with a card for each domain, and each domain's pages together under its name, as API documentation is laid out by API. |
