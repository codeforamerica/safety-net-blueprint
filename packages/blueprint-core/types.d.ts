/**
 * The contract pipeline.
 *
 *   discover → load → build → validate, with generate() alongside
 *
 * Only `discover` reads a directory, and nothing here writes: the caller
 * decides where output goes. Everything between operates on documents
 * already in memory, which is what makes each stage testable without a
 * filesystem.
 *
 * `generate`, `build` and `validate` take the whole document set rather
 * than one document, because the questions they answer are cross-file. A
 * composition projects into a sibling spec, an enum is injected from another
 * document, a state machine's references resolve against schemas declared
 * elsewhere, and a JSON Schema check needs every document registered before
 * any one of them can be validated.
 */

/** Contract types the pipeline recognizes. */
export type ContractType =
  | 'openapi'
  | 'asyncapi'
  | 'arazzo'
  | 'state-machine'
  | 'rules'
  | 'rules-examples'
  | 'graph'
  | 'compositions'
  | 'annotations'
  | 'registry'
  | 'sla-types'
  | 'metrics'
  | 'schema'
  | 'components'
  | 'mock-data'
  | 'config'
  | 'overlay'
  /** A package's `blueprint.yaml`: its sources and URL prefix. It has no URL of its own. */
  | 'package'
  /** A contract following a schema a package declares, which its `$schema` names by URL. */
  | 'custom'
  | 'unknown';

/** A contract file found on disk, with its position in the set. */
export interface DiscoveredFile {
  /** Absolute path. */
  path: string;
  /**
   * Path relative to the directory discovery started from. Part of a
   * document's identity within the set: a generated overlay addresses its
   * target by relative path.
   */
  relativePath: string;
  /**
   * What other contracts call the file in a `$ref`: the `$id` it declares,
   * or else the URL prefix in the `blueprint.yaml` of the package the
   * discovered folder is in, followed by the file's path within that
   * package's source folder. A folder's package
   * is the nearest folder at or above it with a package.json. Null when that
   * package has no `blueprint.yaml`, or the file is in none of its sources.
   */
  url: string | null;
  /**
   * The npm name of the package the file comes from, such as
   * `@codeforamerica/blueprint-core`: the package's identity, as an import
   * names it. Null for a file in a folder that belongs to no package, or, in a
   * build, for the set's own files when its `blueprint.yaml` gives no URL.
   */
  package: string | null;
  /**
   * Where the file is in its package's repository: the web address its
   * package.json's `repository` gives, written as a browser opens it, and the
   * file's path there, the package's `directory` followed by its path in the
   * package, such as `packages/blueprint-core/base-contracts/components/responses.yaml`.
   * In a build, from its manifest; a package with several source folders
   * gives its files the package's folder, since the build doesn't say which
   * holds each. Null for a file in no package, one whose package.json names
   * no repository, or one a generator added.
   */
  repository: { url: string; path: string } | null;
  type: ContractType;
  /**
   * Which domain the file belongs to: `info.x-domain`, then a top-level
   * `domain`, then a path segment or filename prefix naming a known domain.
   * Null when none of those identify one.
   */
  domain: string | null;
}

/** One `$ref` in a document and what it points at within it. */
export interface RefEntry {
  /** The ref, as written. */
  ref: string;
  /** The fragment, e.g. `/components/schemas/Application`. */
  pointer: string;
  /** True when the ref names another file. */
  external: boolean;
  /** The file part, or null for a same-document ref. */
  file: string | null;
  /** The schema name: the last segment of the fragment. */
  name: string | null;
  /**
   * Whether the pointer resolves within this document. Null for external
   * refs, which `extract(docs, 'references')` resolves across the set. Tracked
   * apart from `target` because a pointer can legitimately address a null node.
   */
  resolved: boolean | null;
  /** The referenced value, or null if external or unresolved. */
  target: unknown;
}

/**
 * A loaded contract document.
 *
 * Plain data, with no methods: the same as JSON, in Node, in a page, and to
 * a validator or generator in any language. `content` is the document in its
 * native shape — what was parsed is what gets written back — and is the
 * source of truth. `refs` and `model` are worked out from it when the Doc is
 * made, so a document with new content is made again, with
 * `load({ ...doc, content })`, never copied with new content. A Doc is frozen,
 * so assigning one of its fields throws; what's inside `content` isn't frozen.
 * Following a `$ref` into another document needs the set:
 * `extract(docs, 'references')`.
 */
export interface Doc {
  path: string;
  /** Null when loaded outside a set; `generate` rejects such a document. */
  relativePath: string | null;
  /**
   * The URL other contracts use in a `$ref` to point at this document: the
   * `$id` it declares, or else its package's `url` prefix followed by its
   * path within the package's source folder, such as
   * `https://contracts.codeforamerica.org/core/components/responses.yaml`.
   * An identifier, not an address; nothing is fetched from it. Null when the
   * document doesn't come from a contract package. From `DiscoveredFile`.
   */
  url: string | null;
  /** The npm name of the package it comes from. From `DiscoveredFile`. */
  package: string | null;
  /** Where it is in its package's repository. From `DiscoveredFile`. */
  repository: { url: string; path: string } | null;
  type: ContractType;
  /** Same derivation as `DiscoveredFile`; falls back to what the content states. */
  domain: string | null;
  /**
   * The API within its domain an OpenAPI or AsyncAPI document belongs to, as
   * its `info.x-api` declares: null for the domain's own API, which is every
   * document of the domain that declares none.
   */
  api: string | null;
  /**
   * The protocols the document's API is reached over, each once, sorted:
   * `['http']` for OpenAPI, and for AsyncAPI what its servers declare, with
   * `wss` read as `ws` and `https` as `http`. Empty for an events AsyncAPI
   * document, which declares no servers because the event bus carries its
   * messages, and for every other type.
   */
  protocols: string[];
  /**
   * Whether the document is an adapter's: an OpenAPI or AsyncAPI document
   * whose root has `x-relationship: { type: external }`, so something outside
   * the contract set, such as the deployment's own service, answers every operation. False for every other document. A single operation can be external too, in an API that
   * isn't: its own `x-relationship` says so.
   */
  adapter: boolean;
  content: Record<string, unknown>;
  /** Every `$ref` in the document, each once, in the order written. */
  refs: RefEntry[];
  /**
   * Normalized view of blueprint-authored types; for an OpenAPI document, the
   * resources it serves and its schemas with a fixed set of values; for an
   * AsyncAPI document or a file of schemas, those schemas. A model is a
   * read-only view of what the document states, never written back — the
   * document stays the source, and tools that speak OpenAPI read it as
   * before. Null for other types, and for content too malformed to read,
   * which validation reports.
   */
  model: StateMachineModel | ApiModel | SchemasModel | null;
}

/**
 * An OpenAPI document read as the resources it serves. Grows by addition:
 * operations will land on `collection` and `item`, schemas on the operations.
 */
export interface ApiModel {
  /**
   * Every server the document lists, each with the path it puts the API under
   * (e.g. `/intake`). The build gives every API one, and release fills it in;
   * in the build, while it's still a placeholder (`${INTAKE_URL}`), its path
   * isn't known, so `base` is empty, as for an address with no path.
   */
  servers: Array<{ url: string; base: string }>;
  /** Every resource, nested ones included, parents before children. */
  resources: ApiResource[];
  /** Its schemas with a fixed set of values (SchemasModel). */
  schemas: Record<string, SchemaValues>;
}

/** What a document of schemas, an AsyncAPI document's or a file of them, says about them. */
export interface SchemasModel {
  /**
   * Each schema that allows only a fixed set of values, by where it is in the
   * document, the pointer a `$ref` to it uses: `#/components/schemas/Speaker`,
   * `#/$defs/RoleType`, or a field's own,
   * `#/components/schemas/Task/properties/status`.
   */
  schemas: Record<string, SchemaValues>;
}

/**
 * A schema's values, in order, from its `enum` or from a `oneOf` of `const`
 * values, each with what it means when the contract gives a `description`.
 */
export interface SchemaValues {
  values: Array<{ value: string | number | boolean | null; description?: string }>;
}

/**
 * A resource: every `segment/{param}` pair in the document's paths, so a
 * nested resource always has its ancestors. Plain data: its parent and
 * children are named by their collection path, which every resource has, and
 * a reader looks them up in `resources` by `paths.collection`.
 */
export interface ApiResource {
  /** The schema its item endpoint returns, changed or read; null when none is stated. */
  name: string | null;
  /** `name` in snake_case, as its events name it: `application_member`. */
  eventName: string | null;
  /** True for one of a parent's singletons. */
  singleton: boolean;
  collection: { segment: string };
  /** No parameter for a collection with no item endpoint. */
  item: { parameter: string | null };
  /** Relative to the server, as OpenAPI writes paths; `item` is null for a resource with no item endpoint. */
  paths: { collection: string; item: string | null };
  /** The parent's collection path; null for a top-level resource. */
  parent: string | null;
  /** Each child's collection path. */
  children: string[];
  /** One record each per item of this resource, at a path with no id of its own; not in `resources`. */
  singletons: ApiResource[];
}

/** A step in a state machine, with branch and loop bodies under `children`. */
export interface StepNode {
  /** `set`, `emit`, `call`, `if`, `match`, `forEach`, or a container kind. */
  kind: string;
  children: StepNode[];
  [field: string]: unknown;
}

/**
 * State machines normalized so every step has the same shape.
 *
 * The authored format nests bodies under a different key per kind — `then`
 * and `else` on if, `when` on match, `do` on forEach — so walking it means
 * knowing all of them. Here a caller recurses `children`.
 */
export interface StateMachineModel {
  machines: Array<{
    object?: string;
    states?: Array<Record<string, unknown>>;
    actions: Array<{ id?: string; steps: StepNode[]; [field: string]: unknown }>;
    events: Array<{ type?: string; steps: StepNode[]; [field: string]: unknown }>;
    procedures: Array<{ id?: string; steps: StepNode[]; [field: string]: unknown }>;
    [field: string]: unknown;
  }>;
  /** Shared procedures on a base machine that declares none of its own. */
  procedures: Array<{ id?: string; steps: StepNode[]; [field: string]: unknown }>;
}

/** A compiled decision graph. Names the contract it came from. */
/** One of a ruleset's constants, with its value, as the compiled graph holds it. */
export interface GraphConstant {
  value: unknown;
  type?: 'integer' | 'number' | 'string' | 'boolean' | 'array' | 'object';
  description?: string;
}

export interface Graph {
  $schema: string;
  /** The format's edition, as major.minor: "1.1" with per-item facts, "1.0" without. Absent means "1.0". */
  formatVersion?: string;
  domain: string;
  ruleset: string;
  outputs: string[];
  inputs: Record<string, unknown>;
  constants?: Record<string, GraphConstant>;
  facts: Record<string, unknown>;
  dependencies: Record<string, string[]>;
}

/**
 * A contract set reduced to data, as `generate(docs, 'artifact')` builds it
 * and `extract(artifact, 'docs')` reads it back.
 *
 * `docs` holds each document stripped of its methods, which JSON cannot carry;
 * reading it back rebuilds them. The OpenAPI documents keep their `$ref`s:
 * they name other documents in the same set, so the set is already complete,
 * and inlining them took the artifact from 0.67 MB to 3.95 MB.
 *
 * Each document carries `relativePath` and no `path`: an absolute path is a
 * fact about the machine that built the file, not about the contract set, and
 * this file gets committed and served. Nothing else is in here either — no
 * build timestamp, no derived facts, no hash — so the same contract set always
 * produces the same bytes.
 */
export interface ContractsArtifact {
  artifactVersion: number;
  /** As a build's, so `extract(artifact, 'docs')` gives each document its URL. */
  manifest: BuildManifest;
  docs: Array<Omit<Doc, 'path' | 'url' | 'package' | 'repository' | 'refs' | 'externalRefs' | 'resolveRef' | 'model'>>;
}

/** One example record, as `extract(docs, 'examples')` groups them. */
export interface ExampleRecord {
  /** The example's key in the source document, e.g. `ApplicationExample1`. */
  key: string;
  /** Same as `key`; kept for callers that display a name. */
  name: string;
  /** The record itself. */
  data: Record<string, unknown>;
  /**
   * Where it's written: a mock-data file, which the mock stores as a record,
   * or the API's inline `components.examples`, which only illustrate — a
   * package's examples may name records a system using it doesn't have.
   */
  source: 'mock-data' | 'inline';
}

/** An OpenAPI Overlay document. */
export interface Overlay {
  overlay?: string;
  info?: { title?: string; version?: string };
  /** The one file the overlay changes, by URL or its path in the set, as the Overlay Specification defines it. */
  extends?: string;
  /** The context the overlay changes: each action applies to the one document of it with the action's path. */
  'x-domain'?: string;
  actions: Array<{
    target: string;
    description?: string;
    [operation: string]: unknown;
  }>;
}

/** A set's settings, as its blueprint.yaml makes them (schemas/blueprint-schema.yaml). */
export interface BuildSettings {
  /** The URL the system's events are from, such as `https://example.com/`: each event's `source` is it followed by its context's name. */
  events?: { source?: string };
  /** How every x-relationship without a style of its own is written. `include` and `embed` aren't implemented yet. */
  relationships?: { style?: 'links-only' | 'expand' | 'include' | 'embed' };
  /** Only `camelCase` is implemented so far; any other value throws. */
  casing?: 'camelCase' | 'snake_case';
  /** Only `offset` is implemented so far; any other value throws. */
  pagination?: { style?: 'offset' | 'cursor' | 'page' | 'links' };
  /** Only `simple` is implemented so far; any other value throws. */
  search?: { style?: 'simple' | 'filtered' | 'post-search' };
}

export interface BuildOptions {
  /**
   * The set's settings, from its blueprint.yaml. Left out, they're the ones the
   * set's own blueprint.yaml among the documents makes. An overlay that still
   * carries a `config:` block, where settings once were, throws, with the lines to move.
   */
  settings?: BuildSettings;
  /**
   * The set's overlays, applied in order. Not the generated ones: the build
   * generates the rules API, events AsyncAPI and endpoint overlays itself,
   * from the contracts as these overlays leave them.
   */
  overlays?: Overlay[];
  /**
   * Keep only documents declaring these domains, with what they need to stand
   * on their own: what they `$ref` or extend, the parts of platform they use,
   * and the scenarios whose every source is kept. A polymorphic type whose
   * resource is left out is mapped to `External`. Omit it for the whole set.
   * A name no document declares throws.
   */
  domains?: string[];
}

export interface BuildResult {
  docs: Doc[];
  /** Conditions worth attention that did not stop resolution. */
  warnings: string[];
  /** What each pass did, for a caller that reports progress. */
  applied: string[];
  /**
   * Which folder of the build holds each package's files, the URL prefix
   * they're known by, and how the build names events. A caller writing the
   * build saves it as `.blueprint/manifest.yaml`, which marks the folder as
   * built, lets `discover` give the built files back their URLs, and tells
   * the mock how to name the events it sends.
   */
  manifest: BuildManifest;
  /** What `validate` reports on the built set, as `validate(docs)` returns it. */
  validation: ValidationResult;
  /**
   * The files installed packages' generators add (blueprint.yaml,
   * `generators`), each `path` under `generated/PACKAGE-NAME/`, or the
   * folder the `outputs.generators` setting names: the
   * build:validate phase's, only when validation reported no error, since
   * they run only on a set that passed; and what the build:load,
   * build:overlay and build:core phases' return that isn't `.yaml`, since
   * their contracts join `docs`. And each package's `docs/` folder, beside
   * its `blueprint.yaml`, under the package's folder in the build, the set's
   * own at the build's root.
   * `encoding` is `base64` for a binary file, whose `content` is its bytes in
   * base64; otherwise `content` is the file's text.
   */
  files: Array<{ package: string; path: string; content: string; encoding?: 'base64' }>;
}

/**
 * A build's manifest: where the system's events are from, and one entry for
 * each package, the set's own included, with its npm name, its folder in the
 * build, and the URL prefix its `blueprint.yaml` gives, if it gives one.
 */
export interface BuildManifest {
  /** Where the system's events are from. Absent when the set's blueprint.yaml says nothing about them. */
  events?: {
    /** The set's `events.source`, such as `https://example.com/`. */
    source?: string;
  };
  packages: Array<{
    /** The package's npm name. Absent for the set's own files, at folder `.`, when the set has none. */
    name?: string;
    /** The package's URL prefix, from its `blueprint.yaml`, such as `https://example.org/documents/`. Absent when it gives its files none. */
    url?: string;
    /** The folder, from the build's root, such as `packages/@x/documents`. */
    folder: string;
  }>;
}

/**
 * One problem validation found, as defs/validators.yaml defines a Finding,
 * without its `severity`: whether it's in `errors` or `warnings` says that.
 * A package validator's rule is shown after its package's name,
 * `@x/checklists/duplicate-item-id`. `rule` identifies the check, for
 * grouping and filtering. `path` is the document's path, then `#` and a JSON
 * Pointer to the place in it, such as `…/workflow-metrics.yaml#/metrics/0/dimensions/1`.
 */
export interface Finding {
  rule: string;
  message: string;
  path: string;
}

export interface DocValidation {
  path: string;
  type: ContractType;
  /** True when there are no errors. Warnings do not make a document invalid. */
  ok: boolean;
  errors: Finding[];
  warnings: Finding[];
}

export interface ValidationResult {
  /** True when every document is ok. */
  ok: boolean;
  results: DocValidation[];
  /** Human-readable rendering, never truncated. */
  report: string;
}

/**
 * Find contract files, optionally of one type.
 *
 * The only function that reads a directory. `path` is a folder, or a set's
 * `blueprint.yaml`, which brings the contract packages the set uses.
 */
export function discover(path: string, type?: ContractType): DiscoveredFile[];

/**
 * Read one contract file, or make a Doc from content in hand.
 *
 * Takes what `discover` returned, so `discover(dir).map(load)` keeps the
 * file's position and domain. A bare path is accepted for a file in no set;
 * `relativePath` is then null and `generate` will refuse the document.
 *
 * Given `content`, nothing is read: the Doc is made from it, which is how a
 * document's content is changed, as `load({ ...doc, content })`, so its `refs`
 * and `model` follow. Its type is found from the content when not given. In a
 * page (the `/browser` entry), `load` takes content only, with its `type`, and
 * refuses a path.
 */
export function load(file: DiscoveredFile | string | (Partial<DiscoveredFile> & { type?: ContractType | string; content: unknown })): Doc;

/**
 * Generate an artifact from a contract set.
 *
 * `graph` produces one compiled decision graph per ruleset, with where each
 * should be written; pass it the built documents, so the set's overlays
 * reach the graph. `build` adds the same graphs to the set, so call this
 * only to compile rules without building. What a contract set generates for itself — the endpoints
 * compositions, rulesets and state machine actions imply, the API document
 * beside each rules file, the events AsyncAPI beside each OpenAPI document —
 * isn't generated here: `build` adds it after the set's overlays.
 *
 * @throws If a document has no `relativePath`, since generated artifacts are
 *   positioned beside the documents they come from.
 * @throws If `type` is not a known artifact kind.
 */
export function generate(docs: Doc[], type: 'graph'): Array<{ path: string; graph: Graph }>;
export function generate(
  docs: Doc[],
  type: 'postman',
  options?: { baseUrl?: string; collectionId?: string | null }
): Record<string, unknown>;
/**
 * The whole contract set as one serializable object, for a browser to boot
 * from. Carries no derived facts and no integrity hash.
 */
export function generate(
  docs: Doc[],
  type: 'artifact',
  options?: {
    /** Keep only these domains, plus `platform`, plus whatever they reference. */
    domains?: string[];
    /**
     * The manifest of the build the documents come from, carried as it is.
     * Omit for one made from the documents' URLs, which has only their packages.
     */
    manifest?: BuildManifest;
  }
): ContractsArtifact;

/**
 * The build: apply the set's overlays, add generated documents and endpoints, inject enums, prefix event types. `release` releases it.
 *
 * @throws When a domain chosen is none the set declares.
 * @throws When an `x-enum-source` names no values, listing every one that doesn't.
 */
export function build(docs: Doc[], options?: BuildOptions): BuildResult;


/** Check the document set. Every type is checked or reported as unchecked. */
export function validate(docs: Doc[]): ValidationResult;


// ---------------------------------------------------------------------------
// Reads over an already-loaded document set.
// ---------------------------------------------------------------------------


/** One SLA type contract's declarations. */
export interface SlaTypesEntry {
  domain: string;
  slaTypes: object[];
  relativePath: string | null;
}

/** One metrics contract's declarations. */
export interface MetricsEntry {
  domain: string;
  metrics: object[];
  relativePath: string | null;
}

/** One config contract's catalogs, keyed by the top-level entry that holds each. */
export interface ConfigEntry {
  domain: string;
  version: string;
  catalogs: Record<string, {
    /** The resource the catalog seeds, as it names it. */
    resourceName: string;
    entries: object[];
    /** The `path` of the OpenAPI document of the domain declaring that resource; null when none does. Look the Doc up in the set by its path. */
    apiPath: string | null;
    /** That resource, in that document's `model`; null with `apiPath`. */
    resource: ApiResource | null;
  }>;
  relativePath: string | null;
}

/**
 * One state machine, with `machine` pointing at the machine itself and
 * `stateMachine` at the document declaring it. `extends` and the `$ref`s in
 * action schemas are already resolved.
 */
export interface StateMachineEntry {
  domain: string;
  object: string;
  /** @deprecated Ignored. A machine governs the resource in its domain named for its object; see `api` and `resource`. */
  apiSpec: string | null;
  /** The `path` of the OpenAPI document declaring the resource the machine governs; null when nothing in its domain serves it. Look the Doc up in the set by its path. */
  apiPath: string | null;
  /** That resource, in that document's `model`; null with `api`. */
  resource: ApiResource | null;
  stateMachine: Record<string, unknown>;
  machine: Record<string, unknown>;
  relativePath: string | null;
}

/** A compositions document, with what it is about. */
export interface CompositionsEntry {
  domain: string;
  /** The compositions document's `path`. Look the Doc up in the set by its path. */
  filePath: string;
  relativePath: string | null;
  /** The `path` of the OpenAPI document declaring the resource its compositions name; null when the domain declares none of them. */
  apiPath: string | null;
  /** That resource, in that document's `model`. */
  resource: ApiResource | null;
}

/** A rules document, with the route each ruleset is evaluated at. */
export interface RulesEntry {
  domain: string;
  /** The rules document's `path`. Look the Doc up in the set by its path. */
  filePath: string;
  relativePath: string | null;
  /** `/{domain}` and the ruleset's endpoint path, or `/{domain}/rules/{ruleset-name}` when it declares none. Rulesets with `endpoint: false` are absent. */
  rulesets: Array<{ name: string; path: string }>;
}

/**
 * One route: a domain or operations, and who answers it
 * (base-contracts/schemas/routing-schema.yaml). A domain's own API is named by the domain;
 * one declared within it, by `domain` and `api`.
 */
export interface Route {
  /** A domain, or `*` for every one. */
  domain?: string;
  /** An operation by id, which is unique in the set, or several. */
  operation?: string | string[];
  /** Only the requests whose JSON body has these values, by dot path: one of several implementations, chosen per request. */
  match?: Record<string, string | number | boolean>;
  except?: Array<{ domain: string } | { operation: string }>;
  to?: string;
  /**
   * Code that answers: in a file, a module's path; in code, a function
   * answering every operation the route covers, or a module of them by operationId.
   */
  handler?: string | RouteHandler | Record<string, RouteHandler>;
  includeHeaders?: string[];
  timeoutMs?: number;
}

/** A routed handler: the request, its path parameters, and the means to publish an event or make another call. */
export type RouteHandler = (
  request: Request,
  context: {
    params: Record<string, string>;
    publish: (event: string, data?: object, options?: { subject?: string; partitionkey?: string }) => Promise<{ status: number; body: unknown }>;
    call: (operationId: string, options?: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown; headers?: Record<string, string> }) => Promise<{ status: number; body: unknown }>;
  },
) => Response | Promise<Response>;

/**
 * Release a build for one environment, without building again: the release
 * step of the Twelve-Factor App's build, release, run. Applies the
 * environment's overlay, which may change only how callers sign in
 * (the framework's `components/security-schemes.yaml`), as Kustomize applies an
 * environment's overlay to a base; fills in every `${VAR}` with the values
 * its env file gives, a whole-value placeholder taking its value's type;
 * then makes every domain API require the release's sign-in. Then it
 * validates the release and, when that passes, runs installed packages'
 * release-phase generators. Generators are commands, so it runs in Node only.
 *
 * @throws When the overlay changes anything but how callers sign in, an
 *   action of it doesn't apply, a `${VAR}` has no value, or the routing isn't
 *   valid for the released contracts: a domain, API, operation or except it
 *   names doesn't exist, a field a match names isn't in a request it routes,
 *   or a route has no one answer
 */
export function release(
  docs: Doc[],
  environment?: {
    /** Its overlay, if it has one. */
    overlays?: Overlay[];
    /** Its env file's text: `NAME=value` lines, `#` comments. */
    envFile?: string;
    /** Values that override the env file's, for the names it declares, such as `process.env`. */
    env?: Record<string, string | undefined>;
    /** Where its calls go (base-contracts/schemas/routing-schema.yaml), checked against the released contracts. */
    routing?: { routing: Route[] };
  },
): ReleaseResult;

export interface ReleaseResult {
  docs: Doc[];
  warnings: string[];
  applied: string[];
  /** What `validate` reports on the release, as `validate(docs)` returns it. */
  validation: ValidationResult;
  /**
   * The files installed packages' release-phase generators add, as
   * `BuildResult`'s `files` are, only when validation reported no error.
   */
  files: BuildResult['files'];
}

/**
 * Read out a fact the documents already state.
 *
 * The counterpart to `generate`. `relationships` indexes endpoints by the
 * contract artifact that generated them, keyed `{type}:{domain}:{id}` from
 * each operation's `x-relationship`; plain `fk` relationships are
 * field-level, not endpoint-level, and are skipped.
 *
 * The other four name contract types, so they read the same vocabulary as
 * `discover(dir, type)`, and each returns one entry per document declaring
 * that section — except `state-machines`, which returns one per machine.
 */
export function extract(
  docs: Doc[],
  type: 'relationships'
): Map<string, { path: string; method: string }>;
export function extract(docs: Doc[], type: 'state-machines'): StateMachineEntry[];
export function extract(docs: Doc[], type: 'compositions'): CompositionsEntry[];
export function extract(docs: Doc[], type: 'rules'): RulesEntry[];
export function extract(docs: Doc[], type: 'sla-types'): SlaTypesEntry[];
export function extract(docs: Doc[], type: 'metrics'): MetricsEntry[];
export function extract(docs: Doc[], type: 'config'): ConfigEntry[];
/**
 * Registry entries, keyed by the type each registry claims.
 *
 * Registries are generic — core knows the format, the contract set declares
 * which types exist — so this groups by what it finds rather than taking a
 * type to look for. Entries merge across documents, later winning, which is
 * how an overlay adds to a registry it did not author.
 */
export function extract(
  docs: Doc[],
  type: 'registries'
): Record<string, Record<string, Record<string, unknown>>>;
/**
 * Example records grouped by context, then by the schema each exemplifies:
 * `result.intake.Application`.
 *
 * Keyed by context first because a schema name is unique only within one.
 * Then by schema name — `Application`, `ApplicationMember` — not by
 * collection. Naming a collection is the mock server's concern; a schema is
 * something the document declares. Each record's `source` says whether it's
 * mock data, which the mock stores, or an API's inline example, which only
 * illustrates.
 *
 * Was `generate(docs, 'examples')`. It groups records the documents already
 * declare rather than producing anything they do not contain, which makes it
 * a readout by `extract`'s own definition.
 */
export function extract(docs: Doc[], type: 'examples'): Record<string, Record<string, ExampleRecord[]>>;
/**
 * The contract set inside an artifact, with each document's methods rebuilt.
 *
 * The one case whose first argument is an artifact rather than a document set.
 * Takes the parsed object, not a path — the caller has already read the file,
 * with `readFileSync` or `await (await fetch(…)).json()`.
 */
export function extract(artifact: ContractsArtifact, type: 'docs'): Doc[];

/** One operation a contract set has, OpenAPI or AsyncAPI. */
export interface Operation {
  /** The operationId, or the AsyncAPI operation's key. */
  id: string;
  /** The domain it's in: its own API, or one declared within it (`api`). */
  domain: string | null;
  /** The API within the domain it's in, as its document's `info.x-api` declares; null for the domain's own. */
  api: string | null;
  /** The relative path of the document that declares it. */
  file: string;
  kind: 'openapi' | 'asyncapi';
  /** An OpenAPI operation's method, upper case. */
  method?: string;
  /** An OpenAPI operation's path, as the document writes it. */
  path?: string;
  /** An AsyncAPI operation's action. */
  action?: 'send' | 'receive';
  /** The event type an AsyncAPI operation sends or receives. */
  event?: string | null;
}

export interface Operations {
  all: Operation[];
  /** Operations whose id another operation in the same document already has. */
  repeated: Operation[];
  /**
   * For each id, every operation that has it: one when the id is unique in
   * the set, more than one when two documents declare it, which validation
   * reports (duplicate-operation-id). An Arazzo step's
   * `$sourceDescriptions.NAME.ID` names `ID`, in the source's document or
   * another part of its domain's API.
   */
  byId: Record<string, Operation[]>;
}

/**
 * Every operation a set has, including the ones the build generates, whether or
 * not the set is resolved yet; null when the set can't be generated.
 */
export function extract(docs: Doc[], type: 'operations'): Operations | null;

/** A problem an error can be (RFC 9457 Problem Details), as the error schema defines its code. */
export interface Problem {
  code: string;
  /** Its package's URL, `problems/` and the code in lowercase with hyphens; null when the error schema's document has no URL. */
  type: string | null;
  title: string;
  description: string;
  /** The statuses the set's responses carry it with. */
  statuses: number[];
}

/** Each problem an error can be, by its code. */
export function extract(docs: Doc[], type: 'problems'): Record<string, Problem>;

/** A `$ref` that points into another document, with what it points at there. */
export interface Reference {
  /** The `path` of the document the ref is in. */
  from: string;
  /** The ref, as written. */
  ref: string;
  /** The `path` of the document it points into; null when that isn't in the set. */
  document: string | null;
  /** Whether what it points at was found. */
  resolved: boolean;
  /** What it points at; null when not found. */
  target: unknown;
}

/**
 * Every `$ref` in the set that points into another document, found by the URL
 * or `$id` it names or by its path relative to the document holding it.
 */
export function extract(docs: Doc[], type: 'references'): Reference[];

