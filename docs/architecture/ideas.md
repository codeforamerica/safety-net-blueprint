# Ideas

Possibilities for the blueprint that nobody is working on. They're kept here so they aren't lost. When someone takes one up, it becomes an issue, and its entry here is removed.

## The Explorer

### Try it

- **Save and load records.** Download what the mock holds as a file, and load one back, including a mock-data YAML file. Useful for demos: set up a state once and start from it later. The event log would come along as history, without the events happening again; event stubs wouldn't. With it, a `--seed=<dir>` option on `blueprint-portal` could build a set of records into the site, as the mock server's `--seed` does.
- **A minimal body for creates,** with only the required fields. Today the Example list offers each sample record, trimmed to what the request accepts.

### Playground

The playground shows capabilities as a designer meets them, in a **moment**: a part of a service a designer designs for. A conversation is the first. A moment is built from framework capabilities, shows the ones the site's contracts have, and its code never names a domain; a site names and describes its moments in its own terms in its Explorer settings in `blueprint.yaml`. None of what follows is decided.

- **More moments,** such as a form (structured data and suggestions), a decision (rules: change the inputs, watch the outcome and its reasons change), a queue of work (workflow, deadlines and timers, with time passing), and proof (documents and data exchange). A capability can appear in more than one moment, as suggestions would in a conversation and a form.
- **Tailoring a moment to a domain.** Names come from the site's config, and behavior from the domain's contracts and overlays. What may be missing: a `subject`, the sample record the moment is about, such as an application, so a transcript and its suggestions attach to it; and a `sample`, an audio file or script the site provides, offered beside the microphone.
- **A voice agent in the conversation.** It hears through transcription and speaks through text-to-speech in the page (Kokoro), which would also make typed lines spoken aloud possible as audio. The audio code taken out of Try it is in commit 6f96fbde.
- **Language and model settings,** once a moment can run against a real service, as in a developer portal. With Whisper in the page they can't show how well a real service does.
- **Copy a request from Activity** as curl or a client call, as browser developer tools do, with a placeholder such as `$TOKEN` for a signed-in call's token.
- **A scripted accuracy test.** Speak a known script with text-to-speech, transcribe it, and score the result by word error rate, to compare models and services. Synthetic speech is cleaner than real speech, so it compares services rather than predicting accuracy in real interviews. Scripted audio could also drive a conformance suite for adapters.

### Beyond Try it

- **Organized by context, opening on the context map.** The Explorer opens on the context map, with nothing to click first. Clicking a context opens its page, with tabs for everything about it, such as its APIs, state machines, rules, events, compositions and scenarios, opening on the most useful one so a second click isn't needed to see anything. The playground doesn't fit this, since a moment such as a conversation crosses contexts: it stays one click away in the header, and each context's page links to the moments it takes part in. Fewer clicks is the rule throughout.
- **One reference for operations, behavior and events.** An operation's card would show what happens behind it: the transition it runs, the guards that can refuse it, the events it publishes and who subscribes. With Try it on, the same things appear in the log as they happen. The state machine docs and the event catalog would become views of that one reference rather than tools of their own.
- **State machines you can walk.** The diagram is already generated. Clicking a transition could move a record, and an illegal one could be refused, so the page for `close` shows the 409 rather than describing it.
- **Compositions previewed.** The assembled shape exists in no schema, so today the page can only describe it. The page could show one built from the sample records.
- **Annotations with a value beside them.** Click a field and see the citation it carries and a value a transition just wrote.
- **Edit and reboot.** Change a transition's `from` state or an income threshold, rebuild the mock in the page, and watch the documented behavior change. A rebuild takes about 12 to 22 ms. For a policy analyst, that turns the documentation into a sandbox.
- **An embedded prototype.** A working intake flow running against the documented contracts, for adoption conversations. Code that runs unmodified, making ordinary `fetch` calls, would need the calls intercepted, with MSW. A Service Worker can't register on `file://`, so this needs a served explorer.

### How the site is built

- **Pages built in memory.** Each page builder would return its files instead of writing them, and be given the other pages' files it needs. Today the site is built in a folder and its pages read each other's output there: the hub finds the pages by scanning folders, and the API reference checks on disk whether a data dictionary exists. In memory, which page depends on which is written in the code rather than kept right by the order of building, no page clears out an earlier build's files first, and tests check returned files without folders. The Explorer's generator could then return what the pages return, rather than building into a temporary folder of its own and returning what's in it (`packages/blueprint-explorer/generators/site.js`).

## Where the mock server could run

`createMockServer({ contracts })` returns a `fetch` with `fetch`'s own signature, so running the mock doesn't have to mean a Node process listening on a port.

- **As a test library.** `createMockServer()` and `vi.stubGlobal('fetch', mock.fetch)` in Vitest or Jest: no port, no server to start or stop. This works today. Stubbing the global `fetch` only reaches code that calls `fetch`; the generated clients use axios, so they're given the mock instead: `createClient({ baseURL, adapter: 'fetch', env: { fetch: mock.fetch } })`.
- **On a CDN, as static files.** `index.html`, the bundle and the contract set. The mock runs in each visitor's tab with its own store, so there's no shared state and no compute to pay for. The API exists only in that tab; nothing on another machine can call it.
- **Serverless, as a request handler.** Cloudflare Workers, Deno Deploy and Vercel Edge take `(Request) => Response` directly. AWS Lambda needs a short adapter between its event shape and `Request`. The real work is state: invocations don't share memory, so a store backed by something outside the process is needed (the store seam in `packages/blueprint-mock-server/src/stores/`).
- **One Durable Object per session.** Each person gets a stateful mock at an address: "here's a live API seeded with my scenario, open it." That lets an agency and a vendor look at the same behavior, which is the hard part of contract work.
- **Inside a Service Worker, as an app's own backend,** so an application works with no network at all: an offline demo.
- **In a WebContainer.** StackBlitz's `@webcontainer/api` runs Node in the browser, so the unmodified Node server could run from a link, with a terminal and no install.

Notes for any of these:
- `better-sqlite3` isn't available on Workers, so the memory store is the only option there until a WASM store exists.
- The event stream (`/platform/events/stream`) holds a `ReadableStream` open. Workers handle that; API Gateway cuts it off after 29 seconds, though Lambda Function URLs support streaming.
- The event bus lives in one process, so events published in one instance never reach a stream in another. Running several instances needs real publish/subscribe.

### Packages worth evaluating

- **`node:sqlite`.** Node 22 has SQLite built in. Replacing `better-sqlite3` would remove the package's only native module, the biggest obstacle to running the Node server anywhere unusual.
- **`@sqlite.org/sqlite-wasm` or `wa-sqlite`.** SQLite in a page, saved to the browser's private file system (OPFS), so records survive a reload. It fits the store seam.
- **PGlite.** Postgres compiled to WASM, which runs in Node and the browser: the same engine on both sides, if a Postgres store ever happens.
- **`undici`'s `MockAgent`.** Node's own `fetch` interception, the Node counterpart to MSW, with no service worker.
- **`itty-router`.** A small `fetch`-native router, if the hand-written route matcher ever stops paying for itself.

Not recommended: `@mswjs/data`. It overlaps the store seam and would mean taking on another project's data model for something the contracts already define.

## Deploying a context for real

A guide for a team building a real backend for a context: the contracts it has say which infrastructure it needs. On AWS, roughly:

| Contract | What it needs | On AWS |
|---|---|---|
| REST API (OpenAPI) | Endpoints, and storage for the resources | API Gateway, Lambda, and DynamoDB or Postgres |
| State machine | Each action checks the current state and its guards, then applies its steps | Logic inside the API's handlers, not a service of its own |
| Timers | Something to call back later | EventBridge Scheduler |
| Events (AsyncAPI) | A bus between contexts, and a stream for pages | EventBridge, and a websocket service for pages |
| Rules | Evaluating a ruleset | `blueprint-rules-engine` inside a Lambda |
| Compositions | Reading several resources and assembling them | A Lambda reading the tables they name |
| Registries and config catalogs | Read-only lists | Static JSON in S3, or bundled with the code |
| Metrics | Counting events and records | Queries over the events log, or CloudWatch |
| Sign-in | Knowing who's calling | Cognito |

It could grow into templates, infrastructure as code a team fills in with its own handlers, though generating backends is something the blueprint has stayed out of. Hosting the mock itself, for a pilot, is under [Where the mock server could run](#where-the-mock-server-could-run).

## Contracts

- **Base definitions for running adapters.** Pieces every running adapter repeats, such as who started it (`startedById`), the key on each event, and accepting events only from whoever started it, could be defined once in core and referred to, as `components/adapter.yaml` defines `metadata` for request-and-answer adapters. Transcription is the only running adapter so far, so what they share can't be told yet. Compare it with the next one first.
- **Checking a build against the package versions it was made with.** A build validated where a different version of a package is installed is checked by that version's validators, which may not fit its contracts. Recording each package's version in the build's manifest, and comparing it with the installed one, would catch it. The cost: the harness's build is committed, so every release's version bump would change it, and the release's version step would have to regenerate it. Look for a way to record and compare versions that doesn't put them in committed output.
- **Service types instead of Data Exchange.** Data Exchange mixes how a consumer calls an outside system, which the adapter kinds now cover for any system, with what it calls for: checking facts about a person with outside authorities, such as SSA, IRS, SAVE and wage records. AI services fit its current definition too. Instead, conventions would define the types of outside service, each with the adapter kind it uses:

  | Service type | Adapter kind | The state's resource |
  |---|---|---|
  | Verification (SSA, IRS, SAVE, wages) | Request and answer, or a job when the source answers later | A verification call, with its audit trail |
  | Rules and eligibility | Request and answer | None; the result lands on the caller's record |
  | Transcription | Running | Transcription session |
  | AI assistance | Running | Assistant session |
  | Document reading | Job | A document-reading job |
  | Notifications | Request and answer | The notice |

  A system that starts work on its own, such as a partner submitting an application, isn't a service type: it calls the consumer's API as a client. What Data Exchange did that still matters would move: the audit of every call comes from each kind's resource and its events, keeping personal data out of the API becomes a rule on adapters, and the catalog is per service type. Verification's federal requirements (7 CFR § 272.8) move with it; whether it needs a domain of its own is part of the rethink.

## Generated clients

- **Fetch as the default HTTP client.** `blueprint-generate-ts-clients` makes clients that send with axios unless `--http-client=fetch` is given, which is how it has worked from the start, with no reason recorded. The fetch client needs no dependency, since browsers and Node 18 and later have `fetch` built in; it's hey-api's own default; and it takes a `fetch` of your own, which is how a page sends its calls to the in-page mock server. Making it the default would leave one kind of client, and the axios option could go, since nothing outside the repo depends on it yet. The generated clients, the golden test of them and the API clients guide would change with it.

## AI services

Generic services others build on, beside the ones planned in ai-services (transcription, document intelligence, the assistant and the voice agent). Each is named for what it owns (`packages/blueprint-core/docs/conventions/naming.md`, `context_names`), most useful first.

- **Redaction.** Find and mask personal information, such as names, Social Security numbers, case numbers and addresses, in text, transcripts and documents, recording what was found and where. Almost every other service needs it before sending content to a model, sharing it or keeping it. Prior art: Amazon Comprehend's PII detection, Azure's PII redaction, Google's Sensitive Data Protection.
- **Translation.** Text, or a transcript's lines, in another language, recording the language and the model. Language access is a legal requirement for benefits programs, and it pairs with transcription for interpreted interviews. Prior art: Amazon Translate, Google Translation, Azure Translator.
- **Speech synthesis.** Text to spoken audio in a chosen voice, for phone lines, reading notices aloud to someone with low vision or low literacy, and the voice agent's voice, recording the voices and what was said to whom. Nothing planned covers it: codeforamerica/ai-services#2 leaves it out of scope. Prior art: Amazon Polly, Azure Speech, Google Text-to-Speech, ElevenLabs.
- **Retrieval with citations.** Search a body of documents, such as policy manuals, returning passages with where they came from, so any assistant can answer with sources. It owns collections, indexed documents and results. Prior art: Azure AI Search, Amazon Bedrock Knowledge Bases, Vertex AI Search.
- **Evaluation.** Run any AI service against examples with known answers and score its results over time. The assistant and document intelligence each plan an evaluation set, so one service would save building it twice. Prior art: OpenAI Evals, Amazon Bedrock's model evaluation, LangSmith.

Not separate services: classifying and extracting from text, which document intelligence does, and can take text as an input it already leaves room for; and identity verification, which is high risk and better bought than built.
