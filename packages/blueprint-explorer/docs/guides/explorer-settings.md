---
description: "Add the Explorer to a contract set and choose its site's settings: its brand, home page, menu and annotations."
---

# Explorer Settings

The [Explorer](../concepts/explorer.md) is the website the tools make from a
[contract set](../../../blueprint-core/docs/guides/contract-sets.md)'s
contracts. This guide adds it to a set and goes through every setting of the
site. For putting the site together with the environments it runs the
contracts in, see [Explorer Portal](explorer-portal.md).

## Adding the Explorer to a set

The Explorer is a
[contract package](../../../blueprint-core/docs/guides/contract-packages.md)
itself. List it in the set's `devDependencies`, so it's the set's own tool and
nobody who uses the set gets it:

```bash
npm install --save-dev @codeforamerica/blueprint-explorer
```

Give its settings under `packages` in the set's `blueprint.yaml`:

```yaml
# blueprint.yaml
packages:
  '@codeforamerica/blueprint-explorer':
    brand:
      name: Orders
    menu:
      - autogenerate: home
      - autogenerate: domains
      - autogenerate: docs
```

Then every build has the site, in `dist/@codeforamerica/blueprint-explorer/`,
made by the Explorer's generator once the build passes validation:

```bash
npx blueprint-build --spec=blueprint.yaml --out=build
```

Publish it on GitHub Pages or any static host.

Validation checks the settings against the `settingsSchema` in the Explorer's
[`blueprint.yaml`](../../blueprint.yaml), which says what each one may be.
`menu` is required; the rest are optional.

## What the build adds

The build's site is documentation only, the same for every
[environment](../../../blueprint-core/docs/getting-started/glossary.md#environment)
(each place the system runs). What runs the contracts — the mock, Try it,
Scenarios and the playground — is added by `blueprint-portal`, which puts the
site together with a release for each environment (see
[Explorer Portal](explorer-portal.md)).

Two more of the Explorer's generators give every operation code samples, in
its `x-codeSamples`: a curl command, and a call through the
[generated TypeScript client](../../../blueprint-cli/docs/api-clients.md). Each
value a caller fills in is written as an OpenAPI runtime expression, such as
`{{$request.path.orderId}}`. The samples are in the built contracts, so other
tools that show `x-codeSamples` show them too. To add a language, see
[Adding code samples in a language](../../../blueprint-core/docs/guides/contract-packages.md#adding-code-samples-in-a-language).

## The menu

`menu` is the menu down the left of every page, top to bottom, in the order
given. Each item is one of three things:

```yaml
menu:
  - autogenerate: home              # the home page
  - getting-started                 # a page of the site's own
  - autogenerate: domains           # what the Explorer builds from the contracts
    hide:
      - platform/resources/metrics
  - autogenerate: docs              # and from the packages' docs
  - label: Help                     # a group of the site's own pages
    items: [help/access, help/support]
```

- **A page of the site's own** is named as it is in the [`pages`](#pages)
  folder, without `.md` or `.html`, with its subfolder for one in a subfolder:
  `getting-started`, `help/access`. It's labeled by its first heading.
- **A group** is a `label` over the site's own pages, listed in `items`.
- **`autogenerate`** is what the Explorer builds: `home`, the home page;
  `domains`, a fold for each
  [domain](../../../blueprint-core/docs/concepts/domains.md) with its pages,
  the set's own domains first and the platform last; or `docs`, a Docs fold:
  every doc of the set's packages that isn't a domain's, such as the
  framework's guides and concepts, its page first, then an item for each
  section. Its `hide`
  leaves out parts of what it builds (see [Hiding](#hiding)).

A page in the pages folder the menu doesn't name is still in the site, for
whatever links to it: a page linked from the home page, or a stand-in sign-in
page an environment sends callers to. A name with no page in the folder, or
with both a `.md` and an `.html` page, stops the build.

### A domain's pages

Under `autogenerate: domains`, each domain has these pages, in this order, as
it has them. The second column is each one's name in a `hide` path.

| Page | In `hide` | What it shows |
|------|------|-------------|
| **Overview** | `overview` | What the domain is, from the first paragraph of its doc, and a card for each of its other pages; then the domains it exchanges calls and events with, what it needs and adds (`overview/package-details`), and the files it's made from. The home page has a card for each domain |
| **Guides** | `guides` | In a portal: the Arazzo scenarios that call its APIs, played a step at a time against the mock server running in the browser ([Scenarios](explorer-portal.md#scenarios)) |
| **Resources** | `resources` | A page for each resource, as its operations' tags group them: its states, its calls, its fields and its events, each a line that opens to the rest. A call that runs a state machine action says what it does, and fields, states and actions show their annotations. Each registry a domain declares has a page too, listed with its resources: its entries and the fields that take their values from it. An adapter's API has no pages, since it's for whoever connects the outside service, not the API's callers. Each operation shows its code samples, a tab for each language. In a portal, they're filled in from the form beside them, and the call goes to the mock running in the page |
| **Rules** | `rules` | Each ruleset's graph, then, laid out as a call is: its inputs and outputs, and beside them, under Try it, its inputs to edit, starting from an example (‹ and › step through them), the call that evaluates them through the generated TypeScript client, following them as they're edited, Evaluate, and the result. Picking an example works it out at once; after editing, Evaluate does. It's worked out in the page, with no request to the service |
| **Data dictionary** | `data-dictionary` | Each field of the writable schemas: its name, type, policy citations and data classification. Export CSV downloads the fields shown as a spreadsheet. Each domain's fields, with their types, are also in `data-dictionaries/DOMAIN-field-inventory.yaml`, one line per field |
| **Playground** | `playground` | In a portal: the demos the domain's package offers ([Playground](explorer-portal.md#playground)) |
| **Docs** | `docs` | Its doc, named for it at the top of its package's docs (`transcription.md`, or the framework's `platform.md`), and the decision records numbered under its name (`decisions`) |

Each domain also has a page of the events it sends, with each one's sender,
what it carries, and who listens for it. It isn't in the menu; its resources'
events link to it.

### Hiding

`hide` lists what to leave out of what an `autogenerate` item builds, each by
its place in the menu, from inside that item: its items' names in lower case,
words joined by dashes, as a path. Under `domains`, a path starts with a
domain's name, or `*` for every domain:

```yaml
- autogenerate: domains
  hide:
    - decision-support               # a whole domain
    - platform/resources/metrics     # one resource of a domain
    - intake/rules                   # one page of a domain
    - '*/playground'                 # a page in every domain
    - '*/overview/package-details'   # part of every domain's overview
    - '*/docs/decisions'             # every domain's decision records
```

Under `docs`, a path is a section of the Docs at the menu's end, or a doc in
one:

```yaml
- autogenerate: docs
  hide:
    - conventions                    # a section
    - guides/explorer-settings       # one doc
```

What's hidden isn't in the site and has no item in the menu, and a link to it
from another page shows as plain text, or is left out when it only points
there, such as the playground's "See it step by step: …". A link in a doc to
a doc the site doesn't have goes to it in its package's repository.

- **A domain** has no pages, its docs included, and no card on the home
  page.
- **A resource** is named as its page is: its tag in lower case with dashes,
  so "Transcription sessions" is `transcription-sessions`. It has no page or
  row in its domain's Resources, and links to its calls show as plain text. A
  developer portal for transcription might leave out Platform's Metrics, since
  transcription declares no metrics, and keep Events and Registries, which
  its callers use.
- **A page in every domain** isn't built at all. Hiding `*/overview` leaves the
  home page without cards, since they open the overviews. In a portal, hiding
  `*/guides` keeps the mock that Try it and the playground run on.
- **`docs/decisions`** are a domain's decision records: why its contracts
  were designed as they are. They're for people writing or changing them, so
  a developer portal for the services' callers can leave them out.
- **`overview/package-details`** is what an overview says about its domain's
  package: what it needs, what it adds to the build and its files. Those are
  for people packaging contracts, so a developer portal for the services'
  callers can leave them out.

A path the menu doesn't have, such as a domain or resource the set doesn't
have, stops the build and lists what there is.

## The site's brand

`brand` is what's on every page: the name and logo in its header, the
publisher in its footer, and its colors.

```yaml
brand:
  name: Orders
  logo: logo.svg                  # in the header, in place of the Blueprint mark
  colors:                         # Code for America's when omitted
    primary: '#1d4f91'
    secondary: '#00718f'
  organization:                   # in the footer; Code for America when omitted
    name: Example Co.
    url: https://example.com
```

- **`brand.name`** is the project's name: in the bar across the top of every
  page, the footer, and the default title. Without it, it's Blueprint.
- **`brand.logo`** is an image, SVG, PNG, JPEG or WebP, relative to the set's
  `blueprint.yaml`, shown beside the name in the home page's header in place
  of the Blueprint mark. The build copies it into the site.
- **`brand.colors`** are named as the
  [U.S. Web Design System](https://designsystem.digital.gov/design-tokens/color/theme-tokens/)
  names a theme's colors: `primary` for the header and headings, `secondary`
  for links and buttons, `accent-cool` and `accent-warm` beside them, `base`
  for text and the page, and `info`, `success`, `warning`, `error` and
  `emergency` for what each says, such as an environment's
  [`notice`](explorer-portal.md#portalyaml). Each is a hex color. Some have
  lighter versions, such as `secondary-light`; one not given is worked out
  from its color. The settings schema lists every name.
- **`brand.organization`** is who publishes the site, named in the footer,
  with a link when it has a `url`. Without it, it's Code for America.

## A site's own content

A site, such as a developer portal, can have pages of its own and a home page
that says what it is. Files the settings name are relative to the set's
`blueprint.yaml`, and the build copies them into the site:

```yaml
pages: pages                      # a folder of the site's own pages
annotations: [reason, policy]     # the annotation fields to show; all when omitted
script: portal.js
home:
  title: Orders Developer Portal  # "NAME Explorer" when omitted
  tagline: APIs for placing and tracking orders. **Try them in your browser.**
  featured:                       # cards above the domains'
    heading: Start here
    links:
      - label: Getting started
        href: pages/getting-started.html
      - label: Live demo
        href: https://example.com/demo
```

- **`annotations`**: see [Annotations](#annotations).
- **`script`**: see [A site's own script](#a-sites-own-script).
- **`home`** is the home page: see [The home page](#the-home-page).

### Pages

`pages` is a folder. Each Markdown page in it becomes an HTML page of the same
name in the Explorer's layout, titled by its first heading: links, code
blocks and tables included. Anything else, an HTML page or an image, is used
as it is.

The [menu](#the-menu) lists the pages it names, in its order. Link a page from
`home.featured` too, to put it on the home page as a card.

### The home page

- **`home.title`** is the home page's title. Without it, it's "*name*
  Explorer".
- **`home.tagline`** is a sentence or two of Markdown under the title. Without
  one, it's "Reference and tools for the *name* contracts."
- **`home.featured.links`** are cards at the top of the home page, above the
  domains' cards, each with a `label` and an `href`: the site's own pages,
  such as `pages/getting-started.html`, or anything else, such as a live
  demo. `home.featured.heading` is their heading, such as Start here, and the
  domains' cards are then headed Domains. There's none by default.

## Annotations

[Annotations](../../../blueprint-core/docs/concepts/contract-metadata.md) are
notes attached to the contracts, such as the policy a field is collected for.
`annotations` lists the annotation fields the site shows, in the data
dictionary and on the API reference's pages. Without it, every
field is shown. Use it to leave out internal fields your readers don't need.

## A site's own script

Name a JavaScript file in the settings, relative to the set's
`blueprint.yaml`, and every page loads it before the mock starts:

```yaml
script: portal.js
```

The script can send some APIs to real services by setting
`BlueprintExplorer.routing`, in the mock server's
[routing](../../../blueprint-core/docs/concepts/routing.md) format: a URL with
`to`, or a `handler` function, such as one that adds the visitor's sign-in
token. Every mock the Explorer starts takes it, and with none, every call
stays in the page.

```js
// portal.js
BlueprintExplorer.routing = [{
  operation: ['startStream', 'pauseStream', 'stopStream', 'requestCredentials'],
  handler: async (request) => { /* add the token, then forward the call */ },
}];
```

On the API reference, an operation whose call leaves the page has a "Real
service" tag beside Send.

The mock server guide's
[routing section](../../../blueprint-mock-server/docs/mock-server.md#answering-in-a-page)
shows a handler that forwards a call. A real service has to accept requests
from the site's address (CORS).

For an adapter to start from, which transcribes in the page, see
[Where each part runs](https://github.com/codeforamerica/safety-net-blueprint/blob/main/packages/transcription/docs/transcription.md#where-each-part-runs-routing)
in the transcription package, `@codeforamerica/contracts-transcription`.
An environment can route calls too, without a script: see
[Routing](explorer-portal.md#routing).
