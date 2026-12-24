/**
 * What each contract type is, stated once.
 *
 * Type detection, filename conventions, and which types are blueprint-authored
 * all read from this table. They were previously three separate lists — an
 * inline table in detectType, filename suffixes hardcoded wherever a sibling
 * spec had to be named, and a hand-maintained set of authored types — which
 * drift independently and fail quietly when they do.
 *
 * Fields, all optional but description:
 *   description  what a document of this type is, in a sentence, for people
 *             reading about contracts (typeDescription)
 *   schema    basename of the blueprint schema a document of this type declares
 *   suffix    filename suffix identifying the type when content does not
 *   aliases   additional suffixes mapping to the same type
 *   authored  true when people write this by hand, so it is extended by
 *             overlay rather than replaced wholesale
 *   domain    whether a document of this type declares a domain:
 *             'required' — it always belongs to one, and validation refuses
 *               one that declares none;
 *             'optional' — it may belong to one or be shared across domains,
 *               so it declares a domain only when it belongs to one;
 *             'none' — it is never one domain's.
 *             No default, and never inferred: no domain means shared.
 *   definesDomain  true for a type that stands on its own, so that a domain
 *             exists because a document of it declares one: OpenAPI, AsyncAPI,
 *             and rules, which can define endpoints with no API. Every other
 *             document attaches to a domain one of these defines.
 */

export const CONTRACT_TYPES = {
  openapi:          { description: 'An API: its endpoints, and the resources they read and change, in OpenAPI.', suffix: '-openapi.yaml', domain: 'required', definesDomain: true },
  asyncapi:         { description: 'The events a domain sends and receives, in AsyncAPI.', suffix: '-asyncapi.yaml', domain: 'required', definesDomain: true },
  // An Arazzo scenario: a sequence of calls toward a goal, which runs as a test
  // and draws a sequence diagram. It declares its domain in info.x-domain, as
  // OpenAPI does — a flow across domains declares the one that owns it.
  arazzo:           { description: 'A scenario: API calls in order toward a goal, in Arazzo, which runs as a test.', suffix: '.arazzo.yaml', domain: 'required' },
  // A document with no machines is a library — guards and procedures any
  // domain inherits through `extends` — and is shared; see requiresDomain.
  'state-machine':  { description: 'A resource\'s states, and what it does when acted on or when an event arrives.', schema: 'state-machine-schema.yaml', suffix: '-state-machine.yaml', authored: true, domain: 'required' },
  rules:            { description: 'Decisions a domain makes, such as whether something qualifies, worked out from what it\'s given.', schema: 'rules-schema.yaml', suffix: '-rules.yaml', authored: true, domain: 'required', definesDomain: true },
  'rules-examples': { description: 'Example inputs for a domain\'s rules, to try them on and see what they decide.', schema: 'rules-examples-schema.yaml', suffix: '-rules-examples.yaml', domain: 'required' },
  graph:            { description: 'A domain\'s rules compiled for tools to run, worked out from its rules.', schema: 'graph-schema.yaml', suffix: '-graph.yaml', domain: 'required' },
  compositions:     { description: 'Views that bring several resources together, read and changed as one.', schema: 'compositions-schema.yaml', suffix: '-compositions.yaml', authored: true, domain: 'required' },
  annotations:      { description: 'Notes on a domain\'s fields, operations and states, such as the policies behind them.', schema: 'annotations-schema.yaml', suffix: '-annotations.yaml', aliases: ['-annotations-docs.yaml'], authored: true, domain: 'required' },
  // Registries are generic: core knows the format, not which types exist. A
  // type like 'policies' is declared by the contracts that need it.
  registry:         { description: 'A named list of entries that other contracts cite, such as policies.', schema: 'registry-schema.yaml', domain: 'required' },
  'sla-types':      { description: 'Deadlines a domain\'s work must meet, such as how many days a record may stay in a state.', schema: 'sla-types-schema.yaml', suffix: '-sla-types.yaml', authored: true, domain: 'required' },
  metrics:          { description: 'Measures worked out from a domain\'s resources, such as how many records are in each state.', schema: 'metrics-schema.yaml', suffix: '-metrics.yaml', authored: true, domain: 'required' },
  // A domain's own resource schemas, or a building block several share.
  schema:           { description: 'Definitions of resources, or parts several domains share, in JSON Schema.', suffix: '-schema.yaml', domain: 'optional' },
  'mock-data':      { description: 'Sample resources the mock server starts with.', suffix: '-mock-data.yaml', domain: 'required' },
  config:           { description: 'Entries a domain\'s API serves that a deploy adds, such as a list of queues.', schema: 'config-schema.yaml', suffix: '-config.yaml', domain: 'required' },
  // Carries `actions:` to apply. One that still carries a `config:` block of
  // settings is an overlay too, so the build can say those settings now go
  // in the set's blueprint.yaml (build/settings.js).
  overlay:          { description: 'Changes applied to other contracts as they\'re built.', suffix: '-overlay.yaml', domain: 'none' },
  components:       { description: 'Parts of an API, such as resource schemas and parameters, kept in a file of their own.', domain: 'none' },
  // A package's blueprint.yaml: its sources and the URL prefix its files are
  // known by. It describes the package, and is no contract of it.
  package:          { description: 'Describes a package: where its contracts are, the settings a project can give it, and what it adds to the build.', schema: 'blueprint-schema.yaml', domain: 'none' },
  // A contract following a schema a package declares, not one of the
  // framework's: the assistant's profile, say. Its $schema names that schema
  // by URL, which says what kind of contract it is. It belongs to a domain an
  // OpenAPI or rules document defines, as a state machine does.
  custom:           { description: 'A contract following a schema a package defines, which its own schema describes.', domain: 'required' },
};

/**
 * What a document of a contract type is, in a sentence: for a Doc's `type`.
 * A `custom` contract's own schema says what it is, in its title and
 * description.
 *
 * @param {string} type - A Doc's type
 * @returns {string|undefined}
 */
export function typeDescription(type) {
  return Object.hasOwn(CONTRACT_TYPES, type) ? CONTRACT_TYPES[type].description : undefined;
}

/**
 * Whether a document has been retired.
 *
 * A deprecated spec stays in the tree for reference but is not resolved,
 * validated or served. Stated once because three callers were each testing
 * `info['x-status']` themselves and a fourth would have made it four.
 *
 * @param {object} content - Parsed document content
 * @returns {boolean}
 */
export function isDeprecated(content) {
  return content?.info?.['x-status'] === 'deprecated';
}

/**
 * The domain a document declares: `info['x-domain']` on OpenAPI, AsyncAPI and
 * Arazzo, `domain` on everything else.
 *
 * Declared, never inferred. Working a domain out from a folder, a filename
 * prefix or the Domain enum split domains in half whenever the guess differed
 * between two files of the same domain, and could not tell a domain's second
 * file from a shared one. A document that belongs to a domain says which, and
 * validation refuses one that does not (`requiresDomain`).
 *
 * @param {object} content - Parsed YAML content
 * @returns {string|null}
 */
export function extractDomain(content) {
  return content?.info?.['x-domain'] ?? content?.domain ?? null;
}

/**
 * The API within its domain an OpenAPI or AsyncAPI document belongs to:
 * `info.x-api`, or null for the domain's own API. A domain's documents are
 * its own API, whatever their files are named; one deployed apart from the rest, such as transcription's
 * sessions, which run in the page, declares an API of its own.
 *
 * @param {object} content - Parsed YAML content
 * @returns {string|null}
 */
export function extractApi(content) {
  return content?.info?.['x-api'] ?? null;
}


/**
 * Whether a document must declare a domain: its type's `domain` is
 * 'required', and it is not a state machine library.
 *
 * The library is the one case the type cannot decide. A state machine document
 * with no machines holds guards and procedures that any domain inherits
 * through `extends`, so it is shared, like a common schema.
 *
 * @param {{ type: string, content?: object }} doc
 * @returns {boolean}
 */
export function requiresDomain(doc) {
  if (CONTRACT_TYPES[doc.type]?.domain !== 'required') return false;
  if (doc.type === 'state-machine' && !Array.isArray(doc.content?.machines)) return false;
  return true;
}

/**
 * The domains a set defines: those its OpenAPI, AsyncAPI and rules documents
 * declare, sorted.
 *
 * @param {{ type: string, domain?: string|null, content?: object }[]} docs
 * @returns {string[]}
 */
export function definedDomains(docs) {
  const domains = new Set();
  for (const doc of docs) {
    const domain = doc.domain ?? extractDomain(doc.content);
    if (CONTRACT_TYPES[doc.type]?.definesDomain && domain && !isDeprecated(doc.content)) domains.add(domain);
  }
  return [...domains].sort();
}

/**
 * `x-relationship.resource` values that name no resource.
 *
 * `External` identifies a record in a system outside the blueprint;
 * `Polymorphic` identifies one whose type is selected by a sibling
 * discriminator field. Neither can be resolved to a schema, so both stay
 * scalar foreign keys — there is nothing to expand or link to.
 */
export const RESERVED_RESOURCES = new Set(['External', 'Polymorphic']);

/**
 * @param {string} [resource] - An x-relationship resource value
 * @returns {boolean} True when the value names no resolvable schema
 */
export function isReservedResource(resource) {
  return RESERVED_RESOURCES.has(resource);
}

/**
 * The domain whose registry an annotations document cites by a type: the one
 * its `registryDomains` lists the type under, or else the document's own.
 * A registry is a domain's list, so `policies` in the tickets domain's annotations is
 * that domain's unless they say it's platform's.
 *
 * @param {object} content - The annotations document's content
 * @param {string} type - A registry type it cites
 * @param {string|null} domain - The document's own domain
 * @returns {string|null}
 */
export function citedRegistryDomain(content, type, domain) {
  for (const [from, types] of Object.entries(content?.registryDomains ?? {})) {
    if (Array.isArray(types) && types.includes(type)) return from;
  }
  return domain;
}

/**
 * The resource a polymorphic reference's type value names: its discriminator's
 * mapping, `{ resource, domain }`, or else the value as a resource name in
 * snake_case (application_member → ApplicationMember). One with no domain is
 * in the reference's own. Null when it maps to External, or the mapping isn't
 * a resource (polymorphic-validator.js reports that).
 *
 * @param {object} relationship - The reference's x-relationship
 * @param {*} value - A value of its type field
 * @param {string|null} domain - The reference's own domain
 * @returns {{ resource: string, domain: string|null }|null}
 */
export function typeResource(relationship, value, domain) {
  const mapped = relationship.discriminator?.mapping?.[value];
  if (mapped === undefined) {
    return { resource: String(value).split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(''), domain };
  }
  if (typeof mapped?.resource !== 'string') return null;
  return { resource: mapped.resource, domain: mapped.domain ?? domain };
}

const BY_SCHEMA = new Map(
  Object.entries(CONTRACT_TYPES)
    .filter(([, def]) => def.schema)
    .map(([type, def]) => [def.schema, type])
);

// Longest suffix first, so -rules-examples.yaml is not claimed by -rules.yaml
// and -annotations-docs.yaml is not claimed by -annotations.yaml.
const BY_SUFFIX = Object.entries(CONTRACT_TYPES)
  .flatMap(([type, def]) => [def.suffix, ...(def.aliases ?? [])].filter(Boolean).map((s) => [s, type]))
  .sort(([a], [b]) => b.length - a.length);

/**
 * The framework's type a `$schema` names.
 *
 * @param {string} schemaRef - Value of a document's $schema
 * @param {string|null} [frameworkUrl] - The framework's URL prefix, from its
 *   blueprint.yaml; without it, a schema is the framework's by file name alone
 * @returns {string|null}
 */
export function typeFromSchema(schemaRef, frameworkUrl = null) {
  if (typeof schemaRef !== 'string') return null;
  const name = schemaRef.split('/').pop();
  const type = BY_SCHEMA.get(name) ?? null;
  // A bare file name is how contracts named the framework's schemas before
  // they had URLs, typed so validation can say which URL it means. A URL is
  // the framework's only at the framework's own prefix: a package's schema of
  // the same file name is the package's.
  if (!type || !schemaRef.includes('/') || !frameworkUrl) return type;
  return schemaRef === `${frameworkUrl}schemas/${name}` ? type : null;
}

/**
 * The framework types a package's schema may extend: kinds of registry and
 * domain config, whose entries the framework leaves for a package to shape.
 * Others the framework reads field by field, so a package writes a schema of
 * its own instead (extends-unsupported).
 */
export const EXTENDABLE = new Set(['registry', 'config']);

/**
 * The framework type a schema is, or extends: through its `allOf` entries and
 * a top-level `$ref`, followed through schemas that extend others. JSON Schema
 * has no notion of a document's type; this reads one from what the schema
 * already says.
 *
 * @param {string} schemaUrl
 * @param {(url: string) => *} contentAt - A schema's content by its URL, or undefined
 * @param {string|null} frameworkUrl - The framework's URL prefix, from its blueprint.yaml
 * @param {(ref: string, fromUrl: string) => string} [urlOf] - The URL a $ref in
 *   the schema at fromUrl names; a build writes refs as paths to files, which
 *   only the caller can find
 * @returns {string|null}
 */
export function extendedType(schemaUrl, contentAt, frameworkUrl, urlOf = (ref, fromUrl) => new URL(ref, fromUrl).href, seen = new Set()) {
  const own = typeFromSchema(schemaUrl, frameworkUrl);
  if (own) return own;
  const schema = contentAt(schemaUrl);
  if (!schema || typeof schema !== 'object' || seen.has(schemaUrl)) return null;
  seen.add(schemaUrl);
  const extended = [schema.$ref, ...(Array.isArray(schema.allOf) ? schema.allOf.map((part) => part?.$ref) : [])]
    .filter((ref) => typeof ref === 'string' && !ref.startsWith('#'))
    .map((ref) => urlOf(ref.split('#')[0], schemaUrl));
  for (const url of extended) {
    const type = extendedType(url, contentAt, frameworkUrl, urlOf, seen);
    if (type) return type;
  }
  return null;
}

/**
 * The type a filename identifies.
 *
 * @param {string} filename
 * @returns {string|null}
 */
export function typeFromFilename(filename) {
  if (typeof filename !== 'string') return null;
  if (filename.split('/').pop() === 'blueprint.yaml') return 'package';
  return BY_SUFFIX.find(([suffix]) => filename.endsWith(suffix))?.[1] ?? null;
}

/**
 * Detect the contract file type from parsed document content and/or filename.
 *
 * Detection order:
 *   1. doc.$schema URI — canonical for all blueprint contract types; any other
 *      schema named by URL is a package's own type, custom
 *   2. doc.openapi / doc.asyncapi version fields — OpenAPI/AsyncAPI have no $schema
 *   3. Filename suffix — fallback for files without a type marker in content
 *
 * @param {string} filename
 * @param {object} [doc] - parsed YAML content (optional)
 * @param {string|null} [frameworkUrl] - The framework's URL prefix, from its
 *   blueprint.yaml, so a package's schema named like one of the framework's
 *   isn't taken for it
 * @returns {string}
 */
export function detectType(filename, doc, frameworkUrl = null) {
  if (doc && typeof doc === 'object') {
    const schema = doc.$schema;
    // A JSON Schema document names a json-schema.org meta-schema. Checked
    // before the blueprint table so these are typed by what they declare
    // rather than falling through to the filename.
    if (typeof schema === 'string' && schema.includes('json-schema.org')) return 'schema';

    const bySchema = typeFromSchema(schema, frameworkUrl);
    if (bySchema) return bySchema;

    // A $schema naming any other schema by URL is a package's own type.
    // discover, with every file in hand, gives one whose schema extends one of
    // the framework's that type instead (extendedTypes).
    if (typeof schema === 'string' && /^https?:\/\//.test(schema)) return 'custom';

    // Version fields are how these three declare themselves; an overlay names
    // the Overlay Specification version the same way OpenAPI and AsyncAPI do,
    // and is not required to carry a -overlay.yaml suffix.
    if (doc.openapi) return 'openapi';
    if (doc.asyncapi) return 'asyncapi';
    if (doc.arazzo) return 'arazzo';
    // Carrying `actions:`, or a `config:` block the build refuses.
    if (doc.overlay) return 'overlay';
  }

  const byFilename = typeFromFilename(filename);
  if (byFilename) return byFilename;

  // OpenAPI component libraries carry no version field or $schema — they are
  // bare maps of component objects. Checked last, so it only ever reclassifies
  // what would otherwise be 'unknown'. One type covers all of them; callers
  // wanting a specific library match on the shape of the objects inside.
  if (isComponentLibrary(doc)) return 'components';
  return 'unknown';
}

/**
 * Whether a document is a bare map of OpenAPI component objects.
 *
 * A component library has no document-level marker at all — no version field,
 * no $schema, no $id — and every top-level key is a component name mapping to
 * an object. Rather than guess at which keys a component carries (Parameter,
 * Response, Schema and Example objects share almost nothing), this checks only
 * that shape. It runs last, so it can only reclassify documents that would
 * otherwise be 'unknown'.
 *
 * @param {object} [doc] - parsed YAML content
 * @returns {boolean}
 */
function isComponentLibrary(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return false;
  if (doc.$schema || doc.$id || doc.openapi || doc.asyncapi) return false;

  const values = Object.values(doc);
  if (values.length === 0) return false;

  return values.every(
    (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  );
}

/**
 * Whether a set's authors write documents of this type by hand.
 *
 * Authored content is extended by overlay; replacing it wholesale discards a
 * baseline the set's authors did not write.
 *
 * @param {string} type
 * @returns {boolean}
 */
export function isAuthored(type) {
  return CONTRACT_TYPES[type]?.authored === true;
}

/**
 * Strip a type's suffix from a path, leaving the stem shared by its siblings.
 *
 * `domains/tickets/tickets-compositions.yaml` → `domains/tickets/tickets`
 *
 * @param {string} path - Relative path within the contract set
 * @param {string} type
 * @returns {string|null} The stem, or null when the path does not carry the suffix
 */
export function stemOf(path, type) {
  const suffix = CONTRACT_TYPES[type]?.suffix;
  if (!suffix || !path.endsWith(suffix)) return null;
  return path.slice(0, -suffix.length);
}

/**
 * The path of a sibling document of another type, sharing a stem.
 *
 * `domains/tickets/tickets` + `openapi` → `domains/tickets/tickets-openapi.yaml`
 *
 * @param {string} stem
 * @param {string} type
 * @returns {string|null} The path, or null when the type has no filename convention
 */
export function siblingPath(stem, type) {
  const suffix = CONTRACT_TYPES[type]?.suffix;
  return suffix ? `${stem}${suffix}` : null;
}

/**
 * The filename at the end of a contract path, optionally with a suffix removed.
 *
 * `node:path`'s `basename` for the one case this package uses it for: naming
 * and comparing contract documents. Written out rather than imported so the
 * modules that compare documents by filename stay free of Node builtins and
 * can run in a browser (#448).
 *
 * Both separators are treated as separators, because callers pass two kinds of
 * string: a `relativePath` within the set, always `/`-separated, and a `path`
 * from `discover`, which is an OS path. `basename` is platform-dependent and
 * splits on `\` only on Windows; this does so everywhere, which is correct for
 * both kinds and wrong only for a posix filename with a literal backslash in
 * it — not a thing a contract set contains.
 *
 * Checked against `basename` case by case in `contract-types.test.js`,
 * including the corners: a trailing separator names the directory it ends, and
 * a suffix that is the entire filename strips to an empty string.
 *
 * @param {string} path - A path separated by `/` or `\`
 * @param {string} [suffix] - Removed from the end of the filename when present
 * @returns {string}
 */
export function fileNameOf(path, suffix) {
  if (typeof path !== 'string') return '';
  // A trailing separator names the directory, so drop it before taking the
  // last segment — `basename('domains/tickets/')` is `tickets`.
  const segments = path.replace(/[/\\]+$/, '').split(/[/\\]/);
  const name = segments[segments.length - 1];
  if (suffix && name.endsWith(suffix)) return name.slice(0, -suffix.length);
  return name;
}

/**
 * Whether a document is an adapter: an API answered outside the contracts,
 * such as the deployment's own service. Its root says x-relationship type external, so every
 * operation is.
 *
 * @param {string} type - The document's contract type
 * @param {object} content
 * @returns {boolean}
 */
export function isAdapter(type, content) {
  return (type === 'openapi' || type === 'asyncapi') && content?.['x-relationship']?.type === 'external';
}

/**
 * The protocols a document's API is reached over, each once, sorted: `http`
 * for an OpenAPI document, and for an AsyncAPI document what its servers
 * declare in `protocol` (`ws`, `kafka`, `amqp`). A secure variant is the same
 * protocol over TLS, so `wss` is `ws` and `https` is `http`; this folding is
 * ours, not AsyncAPI's.
 *
 * An events AsyncAPI document declares no servers, so it has none: the
 * deployment's event bus carries its messages. That is what tells an event
 * document from one an API is reached over, such as a WebSocket (`['ws']`). A document whose servers speak more than one protocol
 * lists each; AsyncAPI lets each channel name the servers it uses.
 *
 * The one place that works it out, read as `doc.protocols` everywhere else.
 *
 * @param {string} type - From `detectType`
 * @param {*} content - The parsed document
 * @returns {string[]}
 */
export function protocolsOf(type, content) {
  if (type === 'openapi') return ['http'];
  if (type !== 'asyncapi') return [];
  const declared = Object.values(content?.servers ?? {})
    .map((server) => String(server?.protocol ?? '').toLowerCase().replace(/^(ws|http)s$/, '$1'))
    .filter(Boolean);
  return [...new Set(declared)].sort();
}
