# Package Components

A contract package can ship UI components alongside its contracts: pieces of
a screen that work with the package's own API, such as a live transcript, the
controls for a transcription session, or, for intake, the parts of an
application form. A state can drop them into its own apps, in whatever
framework it uses, and someone who doesn't write code can see the components a
package offers and put them together into screens.

> **Status: Experimental.** The components, the renderer set's building
> blocks and the context keys a page provides may change without notice until
> a builder has put them to use. Don't build a renderer set of your own yet.

A component here is a web component: an HTML element of its own, defined in
JavaScript, that works in any page, the way a built-in element such as a
button does ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_components)).

## How the parts fit together

- **A package's components** are in its `web-components/` folder, exported as
  `./web-components`, so
  `@codeforamerica/contracts-transcription/web-components` imports
  transcription's. The name says what they are, web components, and keeps
  them apart from OpenAPI's `components` and core's shared contract files
  under `core/components/`.
- **Each component has two halves.** Its logic loads and changes records
  through the package's API, such as a transcript view loading a transcript and
  following its new lines. Its rendering never writes markup of its own: it
  asks for building blocks by name, such as a list for the lines and a button
  for Pause.
- **The page gives the components two things,** on any element that contains
  them:
  - **the API client,** the package's generated TypeScript client, pointed at
    a mock or a real server, which the logic calls;
  - **a renderer set,** the design system's building blocks: an object that
    maps each building block's name to a function that returns that design
    system's markup for it. With none, the components use the plain default
    set in core's `./web-components`, beside the keys the page provides these two
    under and the base every package's components extend.
- **When a call fails,** a component says so in a few words for the person
  using it, and fires `blueprint-error` (core's `errorEvent`), which bubbles
  up to the page. Its detail is an `Error`: its `message` what the person was
  told, its `cause` what went wrong. The page puts that wherever it keeps such
  things, as the explorer's playground does in Activity. React's error
  boundaries split it the same way: a short fallback on screen, the error
  handed up to the app.
- **Each package describes its components** in a Custom Elements Manifest,
  which tools read to list them and their properties.
- **Each package gives examples of its components** as stories in
  [Component Story Format](https://storybook.js.org/docs/api/csf),
  `*.stories.js` beside them, using records its own mock data seeds and its
  own config's ids, so they work in any set that uses the package.
  The explorer shows them on the context's Components tab, running on its
  mock, with their code; Storybook reads the same files as they are. A
  story's args are the component's properties, as Storybook's web components
  renderer sets them; one that puts several components together has a render.
  Each story is named for the state it shows, such as "Recording", and says
  what you're looking at in Storybook's `parameters.docs.description.story`,
  which the explorer shows above it.

So a state with its own design system writes one renderer set, about a dozen
small functions, and every package's components look like the rest of its
apps.

## Key design decisions

| # | Decision | Summary |
|---|----------|---------|
| 1 | [Components ship in the contract package](#decision-1-components-ship-in-the-contract-package) | Beside the contracts they're built on, versioned with them. |
| 2 | [Web components, written with Lit](#decision-2-web-components-written-with-lit) | One component for every framework. |
| 3 | [Rendered into the page, not a shadow root](#decision-3-rendered-into-the-page-not-a-shadow-root) | The page's CSS styles them. |
| 4 | [Logic apart from rendering, with renderer sets](#decision-4-logic-apart-from-rendering-with-renderer-sets) | No design system built in. |
| 5 | [The page supplies the client and the renderer set](#decision-5-the-page-supplies-the-client-and-the-renderer-set) | Through the Context Community Protocol. |
| 6 | [Described by a Custom Elements Manifest](#decision-6-described-by-a-custom-elements-manifest) | The description tools already read. |

### Decision 1: Components ship in the contract package

**Status:** Decided: B

**What's being decided:** Where a context's components live.

**Considerations:**
- A component is built on its context's API, so a change to the contract can
  change what the component sends or reads. A component and the contract it
  was built for belong at the same version.
- A set that uses only the contracts shouldn't install UI code.
- Every additional package is another thing to version, publish and depend on.

**Options:**
- **(A)** A package beside each contract package, such as
  `components-transcription`, depending on it. Its version can drift from the
  contract it was built for, and each context needs two packages.
- **(B) ✓** In the contract package, under its own export, `./web-components`,
  with Lit as an optional peer dependency
  ([npm](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#peerdependenciesmeta)).
  The contract and its components share a version. A set that imports only the
  contracts never loads the components, and npm doesn't install an optional
  peer dependency on its own. The package keeps its name: its components are
  built from its contracts.

### Decision 2: Web components, written with Lit

**Status:** Decided: C

**What's being decided:** What a component is built as, and with what.

**Considerations:**
- States build their apps in React, Angular, Vue or none of them. A component
  written for one framework can't be used in the others.
- A web component is a browser standard, so it works in any of them: in a
  React or Angular app it's used like any other HTML element. React supports
  them natively from React 19
  ([React](https://react.dev/blog/2024/12/05/react-19#support-for-custom-elements)).
- Writing them by hand means redoing, in each component, what a library does
  once: rendering again when data changes, and keeping logic apart from markup.

**Options:**
- **(A)** Components in one framework, such as React. Every app in another
  framework would need its own copy.
- **(B)** Web components with no library. No dependency, but each component
  carries its own rendering and update code.
- **(C) ✓** Web components written with [Lit](https://lit.dev/), Google's
  library for web components, which descends from its Polymer project. It's
  about 5 KB, on version 3, and widely used: about 11.7 million downloads a
  week from npm in December 2026, and the base of Adobe's
  [Spectrum Web Components](https://opensource.adobe.com/spectrum-web-components/)
  and [Web Awesome](https://webawesome.com/). An app that uses a component
  doesn't need to know Lit is in it. Its reactive controllers hold a
  component's logic apart from its rendering
  ([Lit](https://lit.dev/docs/composition/controllers/)), which Decision 4
  depends on.

### Decision 3: Rendered into the page, not a shadow root

**Status:** Decided: B

**What's being decided:** Whether a component's markup is sealed off from the
page's CSS.

**Considerations:**
- A shadow root is a web component's own private part of the page. CSS from
  outside can't reach into it, except through CSS custom properties (CSS
  variables), the parts it exposes with `::part`, and the content passed into
  its slots ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/::part)).
- A design system styles the page with its own CSS and class names, such as
  USWDS's `usa-` classes. Sealed off, a component can't take them.
- A label outside a shadow root can't name an input inside it, through `for`
  or `aria-labelledby`, until browsers ship Reference Target, which no browser
  has yet
  ([Chromium](https://groups.google.com/a/chromium.org/g/blink-dev/c/eBx3sXIfJnw)).
- Without a shadow root, the page's CSS can also reach a component by accident,
  so its markup is the renderer set's, and keeps to the design system's own.

**Options:**
- **(A)** A shadow root, Lit's default. Styles stay sealed, and the page can
  change only what the component exposes.
- **(B) ✓** Rendered into the page, in what's called the light DOM: a Lit
  component that renders into itself. The page's design system styles it like
  any other markup, and labels and inputs work as they do anywhere else.

### Decision 4: Logic apart from rendering, with renderer sets

**Status:** Decided: C

**What's being decided:** How a component works with whichever design system
the page uses.

**Considerations:**
- Code for America is building a design system of its own, states have
  theirs, and some use USWDS. A component that builds in one design system
  looks wrong in the rest.
- A design system is more than colors and fonts: it has its own markup and its
  own buttons, inputs and alerts.
- Tools that build forms from a schema solve the same problem the same way:
  one core with the logic, and a set of renderers for each design system.
  [react-jsonschema-form](https://rjsf-team.github.io/react-jsonschema-form/docs/advanced-customization/custom-themes)
  has themes of widgets and templates,
  [JSON Forms](https://jsonforms.io/docs/renderer-sets) has renderer sets,
  and [Form.io](https://help.form.io/developers/form-development/form-templates)
  has template packs, including an official one for USWDS. Each defines what a
  set supplies in its own way: no standard says which building blocks a design
  system supplies, or what each is given.

**Options:**
- **(A)** Build on one design system, such as USWDS. Everyone else restyles it
  or rewrites it.
- **(B)** Plain markup themed only through design tokens, named values such as
  colors and spacing. A design system's colors would carry over, its markup
  wouldn't.
- **(C) ✓** Logic apart from rendering. Each component's logic is a Lit
  reactive controller that uses the API. Its rendering asks for building blocks
  by name from a renderer set, an object of functions, each taking plain values
  and returning a design system's markup: a button is given its label, whether
  it's disabled and what happens when it's pressed. Core ships a plain default
  set; a design system supplies its own.

  No standard says which building blocks a design system supplies, and web
  components have no standard names. Each building block is named for the
  [WAI-ARIA role](https://www.w3.org/TR/wai-aria-1.2/#role_definitions) of what
  it draws, such as `button`, `combobox` or `status`: the W3C's vocabulary for
  what a piece of UI is, apart from any design system, which a renderer set
  honors for accessibility anyway. What each is given is ours.

### Decision 5: The page supplies the client and the renderer set

**Status:** Decided: C

**What's being decided:** How a component gets the API client it calls and the
renderer set it draws with.

**Considerations:**
- The same component runs against the in-page mock in the explorer, and against
  a state's servers in its own app, signed in as that app's user.
- A page may hold components from several packages, and may use one design
  system in one part and another elsewhere, such as the explorer around a
  state's components.
- A component's attributes are visible in the page's markup, so an address or a
  credential there would be too.

**Options:**
- **(A)** Attributes on each component, such as the API's address. Every
  component repeats them, and sign-in has nowhere to go.
- **(B)** One global setting for the page. Every component on the page gets
  the same client and design system.
- **(C) ✓** Through the [Context Community Protocol](https://github.com/webcomponents-cg/community-protocols/blob/main/proposals/context.md),
  from the Web Components Community Group: a component asks for what it needs
  with a `context-request` event, and the nearest element above it that
  provides it answers. Lit implements it in
  [`@lit/context`](https://lit.dev/docs/data/context/), which works with
  components written without Lit too. The page provides the client and the
  renderer set once, on an element around the components, and a different part
  of the page can provide others.

### Decision 6: Described by a Custom Elements Manifest

**Status:** Decided: C

**What's being decided:** How tools, and the people using them, find out what
components a package has and what each one takes.

**Considerations:**
- Putting components together without code needs a list of them, each with its
  properties and events, and descriptions a person can read.
- Each builder of this kind, such as Storybook, Puck, Builder.io or Plasmic,
  has its own format for that list.

**Options:**
- **(A)** A format of our own. Only our tools would read it.
- **(B)** One builder's format, such as Storybook's. It ties the description
  to that tool.
- **(C) ✓** A [Custom Elements Manifest](https://github.com/webcomponents/custom-elements-manifest),
  `custom-elements.json`, the Web Components Community Group's format for
  describing web components: their tag names, attributes, properties, events
  and slots. It's a community format, not a W3C standard, and the only one for
  web components. It's generated from the components' code by
  `@custom-elements-manifest/analyzer`, and a package names it in the
  `customElements` field of its `package.json`. Storybook reads it to build each
  component's controls ([Storybook](https://storybook.js.org/docs/api/arg-types)),
  and community tools make editor autocomplete and framework types from it.

## Later

- **A builder,** where someone puts a package's components together into
  screens and runs them against the in-page mock.
- **Renderer sets for design systems,** such as USWDS and Code for America's.
- **Theming with design tokens,** in the W3C Design Tokens Community Group's
  format, whose first stable version came out in October 2025
  ([Design Tokens](https://www.designtokens.org/tr/2025.10/format/)), given to
  the components as CSS custom properties.
- **Components for other contexts,** such as intake's application form.
