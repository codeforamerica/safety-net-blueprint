#!/usr/bin/env node
/**
 * Generate TypeScript clients from built OpenAPI specs.
 * For use in the repositories of applications built on the contracts.
 *
 * Usage:
 *   blueprint-generate-ts-clients --spec=./release/local --out=./src/api
 *
 * This script:
 * 1. Discovers all OpenAPI spec files in --spec file or directory
 * 2. Generates typed API client using @hey-api/openapi-ts for each domain
 * 3. Creates search helper utilities
 * 4. Creates index.ts that re-exports all domains
 * 5. Outputs directly to --out directory (no package structure)
 *
 * Output structure:
 *   {out}/
 *     index.ts                  # Re-exports all domains and search helpers
 *     search-helpers.ts         # Query string builder utilities
 *     tickets/
 *       index.ts                # SDK functions + types + Annotations re-export (if annotation files found)
 *       sdk.gen.ts              # getTicket, createTicket, etc.
 *       types.gen.ts            # TypeScript interfaces
 *       zod.gen.ts              # Zod schemas for validation
 *       annotations.ts          # Domain annotations as Annotations const (if annotation files found)
 *       client/                 # HTTP client utilities
 *     orders/
 *     users/
 */

import { spawn } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, copyFileSync, realpathSync } from 'fs';
import { join, dirname, basename, resolve as resolvePath } from 'path';
import { isDeepStrictEqual } from 'util';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import yaml from 'js-yaml';
import { discover, load } from '@codeforamerica/blueprint-core';
import { bundleSpec } from './lib/bundle.js';
import { collectNamedEnumDefs } from './collect-named-enum-defs.js';
import { parseFlags } from './lib/flags.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const clientsRoot = join(__dirname, '..');
const assetsDir = join(__dirname, '..', '..', 'blueprint-core', 'assets');

/**
 * Parse command line arguments
 */
function parseArgs(argv = process.argv.slice(2)) {
  const flags = parseFlags({
    spec: { type: 'string' },
    out: { type: 'string' },
    'http-client': { type: 'string', default: 'axios' },
    'preserve-x-extensions': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  }, { args: argv });
  return {
    spec: flags.spec ?? null,
    out: flags.out ?? null,
    help: flags.help,
    preserveXExtensions: flags['preserve-x-extensions'],
    httpClient: flags['http-client'],
  };
}

function showHelp() {
  console.log(`
Generate TypeScript Clients

Generates a TypeScript SDK, with Zod schemas, for each domain of a build or
release. Generate from a release, so each API's address is the environment's.

Usage:
  blueprint-generate-ts-clients --spec=<file-or-dir> --out=<dir>

Flags:
  --spec=<file-or-dir>       A release or build folder, or one OpenAPI document (required)
  --out=<dir>                Output directory for generated clients (required)
  --preserve-x-extensions    Keep x-relationship in the schemas the generator reads,
                             instead of removing it first
  --http-client=<axios|fetch>
                             The HTTP client the SDK sends requests with (default axios). fetch
                             needs no dependency and takes a fetch of your own, such as the
                             in-page mock's
  -h, --help                 Show this help message

Example:
  blueprint-generate-ts-clients --spec=./release/local --out=./src/api

Output structure:
  {out}/
    index.ts                  # Each domain as a namespace, and the search helpers
    search-helpers.ts         # Query string builder utilities
    tsconfig.json
    tickets/
      index.ts                # SDK functions, types, and Events, Annotations and Rules when there are any
      sdk.gen.ts              # listTickets, getTicket, createTicket, etc.
      types.gen.ts            # TypeScript types
      zod.gen.ts              # Zod schemas for validation
      events.ts               # Typed events (if the API sends any)
      annotations.ts          # The domain's annotations (if annotation files found)
      rules.ts                # Each ruleset's evaluate (if the domain has rulesets)
      client/                 # HTTP client utilities
    platform/
`);
}

/**
 * Execute a command and return a promise
 */
function exec(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    console.log(`  Running: ${command} ${args.join(' ')}`);
    const child = spawn(command, args, {
      stdio: 'inherit',
      shell: true,
      ...options
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Command failed with exit code ${code}`));
      } else {
        resolve();
      }
    });

    child.on('error', reject);
  });
}

/**
 * Resolve the openapi-ts binary path from blueprint-cli's own node_modules.
 * Using createRequire avoids npx, which would otherwise download @latest on a
 * cold cache instead of using the locally installed version.
 */
function resolveOpenApiTsBin() {
  const _require = createRequire(import.meta.url);
  const pkgJsonPath = _require.resolve('@hey-api/openapi-ts/package.json');
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  const binSpec = pkgJson.bin;
  const binRelPath = typeof binSpec === 'string' ? binSpec : binSpec['openapi-ts'];
  return join(dirname(pkgJsonPath), binRelPath);
}

/**
 * Strip x-relationship from all schema properties in a bundled spec object.
 *
 * The mock server needs x-relationship preserved in built specs to detect
 * expand/links-only fields at runtime. hey-api does not understand this
 * extension and may behave unexpectedly when it appears on schema properties,
 * so we remove it from the bundled spec before code generation.
 *
 * Mutates the spec in place.
 *
 * @param {object} spec - Bundled OpenAPI spec object
 */
/**
 * Hand hey-api each fixed set of values the documents write as a `oneOf` of
 * `const`, JSON Schema's way to give each value a meaning, in the form it
 * reads: an `enum`, which it makes a named const (TranscriptEntryKind.GAP),
 * with each value's meaning in `x-enum-descriptions`, which it writes as the
 * member's doc comment. Read as a `oneOf`, it gives only a union of the values.
 * Which schemas, and their values, are the documents' models' (core's
 * Doc.model.schemas), by where each is; a schema written as an `enum`
 * already is one. Mutates the spec in place.
 *
 * @param {object} spec - The domain's bundled spec
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - Its documents
 */
function describedEnums(spec, docs) {
  const at = (pointer) => pointer.slice(2).split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((node, segment) => (node && typeof node === 'object' ? node[segment] : undefined), spec);
  for (const doc of docs) {
    for (const [pointer, { values }] of Object.entries(doc?.model?.schemas ?? {})) {
      const schema = at(pointer);
      if (!schema?.oneOf || schema.enum) continue;
      schema.enum = values.map(({ value }) => value);
      if (values.some(({ description }) => description)) schema['x-enum-descriptions'] = values.map(({ description }) => description ?? '');
      delete schema.oneOf;
    }
  }
}

function stripXRelationship(spec) {
  const schemas = spec?.components?.schemas;
  if (!schemas) return;
  for (const schema of Object.values(schemas)) {
    stripXRelationshipFromSchema(schema);
  }
}

function stripXRelationshipFromSchema(schema) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.properties) {
    for (const prop of Object.values(schema.properties)) {
      delete prop['x-relationship'];
      stripXRelationshipFromSchema(prop);
    }
  }
  if (Array.isArray(schema.allOf)) {
    for (const entry of schema.allOf) stripXRelationshipFromSchema(entry);
  }
}

/**
 * Create openapi-ts config file
 */
const CLIENT_PLUGINS = { axios: '@hey-api/client-axios', fetch: '@hey-api/client-fetch' };

function createOpenApiTsConfig(inputPath, outputPath, httpClient = 'axios') {
  const config = `// Auto-generated openapi-ts config
export default {
  input: '${inputPath}',
  output: {
    path: '${outputPath}',
  },
  plugins: [
    {
      name: '@hey-api/typescript',
      enums: 'javascript',
      style: 'PascalCase',
    },
    {
      name: '@hey-api/sdk',
      validator: true,
    },
    {
      name: 'zod',
      dates: { offset: true },
    },
    {
      name: '${CLIENT_PLUGINS[httpClient]}',
    },
  ],
  types: {
    dates: 'types+transform',
    enums: 'javascript',
  },
};
`;
  return config;
}

/**
 * Convert a kebab-case domain name to a PascalCase export name.
 * e.g. 'intake' → 'IntakeAnnotations', 'case-management' → 'CaseManagementAnnotations'
 * Kept for external callers; not used internally (annotations are now exported as `Annotations`
 * inside each domain package, accessible as `intake.Annotations`).
 * @param {string} domain
 */
function domainToAnnotationExportName(domain) {
  return domain
    .split('-')
    .map(s => s.charAt(0).toUpperCase() + s.slice(1))
    .join('') + 'Annotations';
}

/**
 * Look for annotation YAML files in `specsDir` and write per-domain `annotations.ts` files.
 * Each domain gets `export const Annotations = {...} as const` inside its own subdirectory,
 * making it accessible as `intake.Annotations` in the generated client with no extra import.
 * Policy data is served by the platform API rather than baked into the client.
 *
 * Populates `annotationDomains` with the domain names that received annotation files.
 *
 * @param {string} specsDir
 * @param {string} outputDir
 * @param {string[]} annotationDomains - mutated in place
 * @returns {Promise<void>}
 */
async function generateAnnotationsAndPolicies(specsDir, outputDir, annotationDomains) {
  // Walk subdirectories so annotations in domain folders (e.g. intake/intake-annotations.yaml)
  // are discovered alongside flat layouts.
  const allFiles = readdirSync(specsDir, { recursive: true })
    .map(f => (typeof f === 'string' ? f : f.toString()));

  // ── Annotations ───────────────────────────────────────────────────────────

  const annotationFiles = allFiles
    .filter(f => f.includes('-annotations') && f.endsWith('.yaml'))
    .sort();

  if (annotationFiles.length === 0) {
    console.log('  No annotation files found, skipping annotations');
    return;
  }

  // Group files by domain. Prefer the `domain:` property declared in the file;
  // fall back to the filename prefix (everything before "-annotations") if absent.
  const domainMap = new Map();
  for (const f of annotationFiles) {
    const data = yaml.load(readFileSync(join(specsDir, f), 'utf8'));
    const baseName = f.split('/').pop();
    const domain = data.domain || baseName.replace(/-annotations.*\.yaml$/, '');
    if (!domainMap.has(domain)) domainMap.set(domain, []);
    domainMap.get(domain).push({ file: f, data });
  }

  // Derive annotation section names from the schema: each section is a
  // property whose $ref is a {Section}AnnotationMap in $defs (e.g. operations,
  // state-machine). The framework's annotations schema, at the URL prefix its
  // blueprint.yaml gives its files; discover brings them with the specs.
  const files = discover(specsDir).map(load);
  const framework = files.find((doc) => doc.type === 'package' && doc.package === '@codeforamerica/blueprint-core');
  const annotationsSchema = files.find((doc) => doc.url === `${framework?.content?.url}schemas/annotations-schema.yaml`)?.content;
  if (!annotationsSchema) throw new Error(`No framework annotations schema among the files discover finds from ${specsDir}.`);
  const annotationSections = Object.entries(annotationsSchema.properties || {})
    .filter(([, property]) => /^#\/\$defs\/\w+AnnotationMap$/.test(property?.$ref ?? ''))
    .map(([section]) => section);

  for (const [domain, entries] of domainMap) {
    const merged = Object.fromEntries(annotationSections.map(s => [s, {}]));
    for (const { data } of entries) {
      for (const section of annotationSections) {
        Object.assign(merged[section], data[section] || {});
      }
    }

    // Write per-domain annotations.ts — `Annotations` is part of the domain namespace.
    const domainDir = join(outputDir, domain);
    mkdirSync(domainDir, { recursive: true });
    writeFileSync(
      join(domainDir, 'annotations.ts'),
      `export const Annotations = ${JSON.stringify(merged, null, 2)} as const;\n`
    );

    // Patch the domain barrel so `import { intake } from './generated'` exposes Annotations.
    const domainIndexPath = join(domainDir, 'index.ts');
    if (existsSync(domainIndexPath)) {
      const existing = readFileSync(domainIndexPath, 'utf8');
      writeFileSync(domainIndexPath, existing.trimEnd() + `\nexport { Annotations } from './annotations.js';\n`);
    }

    annotationDomains.push(domain);
    console.log(`  ✓ Generated ${domain}/annotations.ts`);
  }
}

/**
 * Recursively walk a parsed YAML object and collect names of any properties
 * declared with nullable: true. Handles allOf/anyOf/oneOf nesting.
 *
 * @param {unknown} obj
 * @param {Set<string>} result - mutated in place
 */
function walkForNullable(obj, result) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) walkForNullable(item, result);
    return;
  }
  if (obj.properties) {
    for (const [name, schema] of Object.entries(obj.properties)) {
      if (schema && schema.nullable === true) result.add(name);
    }
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') walkForNullable(val, result);
  }
}

/**
 * Walk all YAML files in a spec directory (recursively) and collect the names
 * of any schema properties declared with nullable: true.
 *
 * Catches nullable annotations in both the main OpenAPI spec and referenced
 * schema files, including overlay-applied values in built specs.
 *
 * @param {string} specDir - path to the built spec directory
 * @returns {Set<string>} field names that should be nullable
 */
function collectNullableFieldNames(specDir) {
  const result = new Set();
  const files = readdirSync(specDir, { recursive: true });
  for (const file of files) {
    if (typeof file !== 'string') continue;
    if (!file.endsWith('.yaml') && !file.endsWith('.yml')) continue;
    try {
      const content = yaml.load(readFileSync(join(specDir, file), 'utf8'), { schema: yaml.DEFAULT_SCHEMA });
      walkForNullable(content, result);
    } catch {
      // Skip unreadable or non-YAML files silently
    }
  }
  return result;
}

/**
 * Post-process a generated zod.gen.ts to add .nullable() to optional fields
 * that @hey-api/openapi-ts missed — specifically, fields declared nullable: true
 * on an allOf-wrapped $ref, which the generator does not translate correctly.
 *
 * Transforms:
 *   fieldName: z.optional(X),  →  fieldName: z.optional(X.nullable()),
 *
 * Uses balanced-paren matching so nested schemas (e.g. z.array(z.string()))
 * are handled correctly without truncation.
 *
 * @param {string} zodGenPath - absolute path to zod.gen.ts
 * @param {Set<string>} nullableFields - field names that need .nullable()
 */
function patchZodGenForNullable(zodGenPath, nullableFields) {
  if (nullableFields.size === 0) return;
  const lines = readFileSync(zodGenPath, 'utf8').split('\n');
  let patched = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^(\s+)(\w+):\s*z\.optional\(/);
    if (!match) continue;
    const fieldName = match[2];
    if (!nullableFields.has(fieldName)) continue;

    // Find the matching closing paren for z.optional( using balanced-paren scan
    const optStart = line.indexOf('z.optional(') + 'z.optional('.length;
    let depth = 1;
    let pos = optStart;
    while (pos < line.length && depth > 0) {
      if (line[pos] === '(') depth++;
      else if (line[pos] === ')') depth--;
      pos++;
    }
    // If closing paren not found on this line, it's a multi-line expression — skip.
    // The allOf-wrapped $ref case always generates as a single line; multi-line
    // expressions like z.optional(z.union([...]) or z.optional(z.enum([...])
    // already handle nullability correctly via z.null() in the union.
    if (depth > 0) continue;

    const closePos = pos - 1; // index of the matching )

    // Skip if already patched (idempotent)
    if (line.slice(optStart, closePos).endsWith('.nullable()')) continue;

    lines[i] = line.slice(0, closePos) + '.nullable()' + line.slice(closePos);
    patched = true;
    console.log(`    nullable patch: ${fieldName}`);
  }

  if (patched) writeFileSync(zodGenPath, lines.join('\n'));
}

/**
 * Main generation function
 */
async function main() {
  const args = parseArgs();
  const { spec, out, help, preserveXExtensions } = args;

  if (help) {
    showHelp();
    process.exit(0);
  }

  if (!CLIENT_PLUGINS[args.httpClient]) {
    console.error(`Error: --http-client takes ${Object.keys(CLIENT_PLUGINS).join(' or ')}, not "${args.httpClient}".\n`);
    showHelp();
    process.exit(1);
  }

  if (!spec || !out) {
    console.error('Error: --spec and --out are required.\n');
    showHelp();
    process.exit(1);
  }

  const specsDir = resolvePath(spec);
  const outputDir = resolvePath(out);

  if (!existsSync(specsDir)) {
    console.error(`Error: Specs directory does not exist: ${specsDir}`);
    process.exit(1);
  }

  console.log(`\nGenerating TypeScript clients...`);
  console.log(`  Specs:  ${specsDir}`);
  console.log(`  Output: ${outputDir}\n`);

  // Clean output directory
  if (existsSync(outputDir)) {
    console.log('Cleaning previous build...');
    rmSync(outputDir, { recursive: true });
  }
  mkdirSync(outputDir, { recursive: true });

  // Discover all OpenAPI spec files (match *-openapi.yaml convention), skipping deprecated specs
  const specFiles = readdirSync(specsDir, { recursive: true }).filter(f => {
    if (!f.endsWith('-openapi.yaml')) return false;
    try {
      return !readFileSync(join(specsDir, f), 'utf8').includes('x-status: deprecated');
    } catch {
      return true;
    }
  });

  if (specFiles.length === 0) {
    console.error(`Error: No OpenAPI spec files found in ${specsDir}`);
    console.error('Expected files like: persons-openapi.yaml, applications-openapi.yaml, etc.');
    process.exit(1);
  }

  console.log(`Found ${specFiles.length} API specs: ${specFiles.map(f => basename(f)).join(', ')}\n`);

  // Build file map once for the whole built contracts directory.
  // Used by collectNamedEnumDefs to resolve external $refs without re-reading from disk.
  const docs = discover(specsDir).map(load);

  const domains = [];

  // One client per domain, built from all of its documents: its own API and
  // any it declares within it. intake's own and its rules document are `intake`.
  const byDomain = new Map();
  for (const file of specFiles) {
    const doc = docs.find((d) => d.relativePath === file);
    if (!doc) throw new Error(`generate-ts-clients: ${file} was found but not loaded as a document of ${specsDir}.`);
    if (!doc.domain) throw new Error(`generate-ts-clients: ${file} declares no domain (info.x-domain).`);
    if (!byDomain.has(doc.domain)) byDomain.set(doc.domain, []);
    byDomain.get(doc.domain).push(file);
  }

  for (const [domain, files] of byDomain) {
    domains.push(domain);
    const domainOutputDir = join(outputDir, domain);
    const configPath = join(outputDir, `${domain}.config.js`);

    console.log(`Generating ${domain}...`);

    // Create domain output directory
    mkdirSync(domainOutputDir, { recursive: true });

    // Bundle each spec (inline all external $refs) so hey-api receives a
    // self-contained spec. Without this, hey-api resolves external refs itself
    // and loses discriminator mapping key associations when hoisting $defs,
    // producing unsatisfiable zod union literals. Then the domain's are
    // merged into one.
    const parts = [];
    for (const file of files) parts.push({ file, spec: await bundleSpec(resolvePath(join(specsDir, file))) });
    const bundledSpec = mergeDomainSpecs(domain, parts);
    // Strip x-relationship before handing to hey-api — the mock server needs
    // this extension at runtime, but hey-api does not understand it and may
    // produce unexpected output when it appears on schema properties.
    // Pass --preserve-x-extensions to skip stripping.
    if (!preserveXExtensions) stripXRelationship(bundledSpec);
    describedEnums(bundledSpec, files.map((file) => docs.find((d) => d.relativePath === file)));
    const bundledSpecPath = join(outputDir, `${domain}-bundled.yaml`);
    writeFileSync(bundledSpecPath, yaml.dump(bundledSpec, { noRefs: true }));

    // Create openapi-ts config pointing at the bundled spec
    const configContent = createOpenApiTsConfig(bundledSpecPath, domainOutputDir, args.httpClient);
    writeFileSync(configPath, configContent);

    // Generate client using @hey-api/openapi-ts.
    // Resolve the binary directly from blueprint-cli's own node_modules so we
    // always use the pinned version rather than relying on npx, which fetches
    // @latest from the registry on a cold cache.
    await exec('node', [resolveOpenApiTsBin(), '-f', configPath]);

    // Clean up bundled spec temp file
    rmSync(bundledSpecPath);

    // Post-process: emit named enum const exports for string enum $defs in external
    // schema files. dereference() inlines these, so hey-api never sees them as named
    // schemas — we append the exports ourselves so consumers can iterate values at runtime.
    const typesGenPath = join(domainOutputDir, 'types.gen.ts');
    if (existsSync(typesGenPath)) {
      const namedEnums = [...new Map(files
        .flatMap((file) => collectNamedEnumDefs(resolvePath(join(specsDir, file)), docs))
        .map((entry) => [entry.name, entry])).values()];
      if (namedEnums.length > 0) {
        patchTypesGenForNamedEnums(typesGenPath, namedEnums);
        // Also patch the domain index.ts barrel — hey-api generates type-only re-exports
        // and won't include our appended value consts. Add explicit value exports so they're
        // reachable from the package entry point.
        const domainIndexPath = join(domainOutputDir, 'index.ts');
        if (existsSync(domainIndexPath)) patchDomainBarrelForNamedEnums(domainIndexPath, namedEnums);
      }
    }

    // Post-process: add .nullable() to fields the generator missed.
    // @hey-api/openapi-ts does not translate nullable: true on allOf-wrapped $ref
    // fields to Zod .nullable() — this patch reads it from the built spec.
    const zodGenPath = join(domainOutputDir, 'zod.gen.ts');
    if (existsSync(zodGenPath)) {
      const nullableFields = collectNullableFieldNames(specsDir);
      if (nullableFields.size > 0) patchZodGenForNullable(zodGenPath, nullableFields);
      validateDiscriminatorLiterals(bundledSpec, zodGenPath);
    }

    // Post-process: Remove unused @ts-expect-error directives
    const clientGenPath = join(domainOutputDir, 'client', 'client.gen.ts');
    if (existsSync(clientGenPath)) {
      let content = readFileSync(clientGenPath, 'utf8');
      content = content.replace(/^\s*\/\/\s*@ts-expect-error\s*$/gm, '');
      writeFileSync(clientGenPath, content);
    }

    // Clean up config file
    rmSync(configPath, { force: true });

    // The domain's events, typed, beside its client: from its events documents,
    // its own API's and any API's declared within it.
    const eventsSpecs = docs
      .filter((d) => d.type === 'asyncapi' && d.domain === domain && d.relativePath?.endsWith('-events-asyncapi.yaml'))
      .map((d) => join(specsDir, d.relativePath));
    if (eventsSpecs.length) {
      const publishes = specFiles.some((f) => basename(f) === 'platform-events-openapi.yaml');
      await generateEventHelpers({ eventsSpecs, domainOutputDir, outputDir, domain, preserveXExtensions, publishes });
    }

    console.log(`  ✓ Generated ${domain}`);
  }

  // Generate annotation TypeScript files when present in the spec dir
  console.log('\nGenerating annotation exports...');
  const annotationDomains = [];
  await generateAnnotationsAndPolicies(specsDir, outputDir, annotationDomains);

  // Generate rules clients from compiled graph files
  console.log('\nGenerating rules clients...');
  generateRules(specsDir, outputDir);

  // Create index.ts that re-exports all domains and search helpers.
  // Annotations are part of each domain namespace (intake.Annotations) — no root-level re-export needed.
  console.log('\nCreating index exports...');
  const toCamel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const domainExports = domains.map(d => `export * as ${toCamel(d)} from './${d}/index.js';`).join('\n');
  const indexContent = [
    domainExports,
    `export { q, search } from './search-helpers.js';`,
  ].join('\n') + '\n';
  writeFileSync(join(outputDir, 'index.ts'), indexContent);
  console.log('  ✓ Created index.ts');

  // Write tsconfig.json so consumers can typecheck the generated clients
  // and so preflight can run tsc --noEmit to validate the output.
  const tsconfig = {
    compilerOptions: {
      target: 'ES2020',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      noImplicitAny: false,
      noEmit: true,
      skipLibCheck: true,
    },
    include: ['./**/*.ts'],
  };
  writeFileSync(join(outputDir, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2) + '\n');
  console.log('  ✓ Created tsconfig.json');

  // Copy search helpers
  const searchHelpersSource = join(assetsDir, 'search-helpers.ts');
  if (!existsSync(searchHelpersSource)) {
    console.error(`  ✗ Error: search-helpers.ts not found at ${searchHelpersSource}`);
    process.exit(1);
  }
  copyFileSync(searchHelpersSource, join(outputDir, 'search-helpers.ts'));
  console.log('  ✓ Copied search-helpers.ts');

  console.log(`\nDone! Generated clients in ${outputDir}`);
  // The example names one of the first domain's own operations.
  const operationId = byDomain.get(domains[0])
    .map((file) => docs.find((d) => d.relativePath === file).content)
    .flatMap((spec) => Object.values(spec.paths ?? {}))
    .flatMap((item) => Object.values(item))
    .find((operation) => operation?.operationId)?.operationId;
  console.log(`\nYou can now import from your API clients:`);
  console.log(`  import { ${toCamel(domains[0])} } from '@/api';`);
  if (operationId) console.log(`  import { ${operationId} } from '@/api/${domains[0]}';`);
}

/** The hey-api config for an API's event types: types only, no client. */
function createEventTypesConfig(inputPath, outputPath) {
  return `// Auto-generated openapi-ts config
export default {
  input: '${inputPath}',
  output: { path: '${outputPath}' },
  plugins: [{ name: '@hey-api/typescript', enums: 'javascript', style: 'PascalCase' }],
};
`;
}

/**
 * A domain's bundled specs as one, for its one client. Paths and
 * components are pooled; a path two documents declare, or a component they
 * declare differently, is an error naming both. A document whose servers
 * differ from the first's, such as an adapter's, keeps them on its own paths,
 * as OpenAPI lets a path item declare its servers.
 *
 * @param {string} domain
 * @param {{ file: string, spec: object }[]} parts
 * @returns {object}
 */
function mergeDomainSpecs(domain, parts) {
  const [first] = parts;
  if (parts.length === 1) return first.spec;
  const merged = { ...first.spec, info: { ...first.spec.info, title: domain }, paths: {}, components: {} };
  const servers = JSON.stringify(first.spec.servers ?? []);
  const pathFrom = new Map();
  const componentFrom = new Map();
  const tags = new Map();
  for (const { file, spec } of parts) {
    const own = JSON.stringify(spec.servers ?? []) !== servers ? spec.servers : null;
    for (const [path, item] of Object.entries(spec.paths ?? {})) {
      if (pathFrom.has(path)) {
        throw new Error(`generate-ts-clients: ${domain} declares ${path} in ${pathFrom.get(path)} and ${file}. A domain's routes are one namespace, so each path is declared once.`);
      }
      pathFrom.set(path, file);
      merged.paths[path] = own ? { servers: own, ...item } : item;
    }
    for (const [section, entries] of Object.entries(spec.components ?? {})) {
      const into = (merged.components[section] ??= {});
      for (const [name, value] of Object.entries(entries ?? {})) {
        const key = `${section}/${name}`;
        if (key in into ? false : componentFrom.has(key)) continue;
        if (name in into && !isDeepStrictEqual(into[name], value)) {
          throw new Error(`generate-ts-clients: ${domain} declares components.${section}.${name} differently in ${componentFrom.get(key)} and ${file}. A domain's client has one of each component, so each means one thing.`);
        }
        if (!(name in into)) componentFrom.set(key, file);
        into[name] = value;
      }
    }
    for (const tag of spec.tags ?? []) if (!tags.has(tag.name)) tags.set(tag.name, tag);
  }
  if (tags.size) merged.tags = [...tags.values()];
  return merged;
}

/**
 * An API's events, typed: the event schemas its events document declares
 * (the build generates it, *-events-asyncapi.yaml), generated by hey-api into
 * events/, and events.ts beside them with a union of the API's events, `is`
 * to narrow one by its type, and, when the set has the platform's events API,
 * `publish` to send one through publishEvent with its data checked by type.
 * Exported from the API's client as `Events`.
 *
 * The schemas are in OpenAPI's schema format, so they're put in a document of
 * their own, bundled as the API's own spec is, as if beside the events
 * document, where its relative refs resolve. Nothing is written beside it.
 */
async function generateEventHelpers({ eventsSpecs, domainOutputDir, outputDir, domain, preserveXExtensions, publishes }) {
  // Each events document's schemas, bundled as if beside it, where its
  // relative refs resolve, then pooled: the domain's own API's and any declared within it.
  const typeOf = new Map();
  const parts = [];
  let events = [];
  const configPath = join(outputDir, `${domain}-events.config.js`);
  const bundledPath = join(outputDir, `${domain}-events-bundled.yaml`);
  try {
    for (const eventsSpec of eventsSpecs) {
      const asyncapi = yaml.load(readFileSync(eventsSpec, 'utf8'));
      const declared = Object.entries(asyncapi?.components?.schemas ?? {});
      if (!declared.length) continue;
      const schemas = Object.fromEntries(declared.map(([name, entry]) => [name, entry?.schema ?? entry]));
      // Each event's type, from its message's name: the channel it travels on.
      for (const message of Object.values(asyncapi?.components?.messages ?? {})) {
        const ref = message?.payload?.schema?.$ref ?? message?.payload?.$ref;
        const name = typeof ref === 'string' ? ref.split('/').pop() : null;
        if (name && message.name) typeOf.set(name, message.name);
      }
      // Bundled in memory, as if beside the events document, so its relative
      // refs resolve and nothing is written into the folder being read.
      const document = { openapi: '3.1.0', info: { title: `${domain} events`, version: '1.0.0' }, paths: {}, components: { schemas } };
      parts.push({ file: eventsSpec, spec: await bundleSpec(eventsSpec, document) });
    }
    if (!parts.length) return;
    const bundled = mergeDomainSpecs(domain, parts);
    events = Object.keys(bundled.components?.schemas ?? {}).filter((name) => typeOf.has(name));
    if (!events.length) return;
    if (!preserveXExtensions) stripXRelationship(bundled);
    writeFileSync(bundledPath, yaml.dump(bundled, { noRefs: true }));
    writeFileSync(configPath, createEventTypesConfig(bundledPath, join(domainOutputDir, 'events')));
    await exec('node', [resolveOpenApiTsBin(), '-f', configPath]);
  } finally {
    rmSync(bundledPath, { force: true });
    rmSync(configPath, { force: true });
  }

  const lines = [
    '// Generated from the events documents of this domain\'s API. Do not edit.',
    `import type { ${events.join(', ')} } from './events/types.gen.js';`,
    ...(publishes ? ["import { publishEvent } from '../platform/index.js';"] : []),
    '',
    '/** Every event this API sends. */',
    `export type Event =\n  | ${events.join('\n  | ')};`,
    '',
    '/** The type of every event this API sends. */',
    "export type EventType = Event['type'];",
    '',
    '/** The event of one type. */',
    'export type EventOf<T extends EventType> = Extract<Event, { type: T }>;',
    '',
    '/**',
    ' * Whether an event is of a type, narrowing it, its data included:',
    " * `if (Events.is(event, 'transcription.session.line_finished')) event.data.text`.",
    ' */',
    'export function is<T extends EventType>(event: { type?: string } | null | undefined, type: T): event is EventOf<T> {',
    '  return event?.type === type;',
    '}',
  ];
  if (publishes) {
    lines.push(
      '',
      '/**',
      ' * Publish an event of this API, through the platform\'s publishEvent, with its',
      ' * data checked by its type. The subject is the record it\'s about, and the',
      ' * partition key, which keeps one subject\'s events in order, defaults to it.',
      ' */',
      'export function publish<T extends EventType>(',
      '  type: T,',
      "  data: EventOf<T>['data'],",
      "  options: { subject: string; partitionkey?: string; source?: string; client?: Parameters<typeof publishEvent>[0]['client'] },",
      ') {',
      '  const { subject, partitionkey = subject, source = `/${type.split(\'.\')[0]}`, client } = options;',
      '  return publishEvent({',
      '    client,',
      '    body: {',
      "      specversion: '1.0', id: crypto.randomUUID(), source, type, subject, partitionkey,",
      "      time: new Date().toISOString(), datacontenttype: 'application/json', data,",
      '    } as Parameters<typeof publishEvent>[0][\'body\'],',
      '  });',
      '}',
    );
  }
  writeFileSync(join(domainOutputDir, 'events.ts'), `${lines.join('\n')}\n`);
  const indexPath = join(domainOutputDir, 'index.ts');
  if (existsSync(indexPath)) {
    const index = readFileSync(indexPath, 'utf8');
    if (!index.includes("from './events.js'")) writeFileSync(indexPath, `${index.trimEnd()}\nexport * as Events from './events.js';\n`);
  }
}

/**
 * Walk a schema object tree and collect all discriminator mapping keys.
 * Returns a Set of string values that should appear as zod literals.
 */
function collectDiscriminatorMappingKeys(obj, result = new Set(), depth = 0, maxDepth = 1000) {
  if (!obj || typeof obj !== 'object') return result;
  if (depth >= maxDepth) return result;
  if (Array.isArray(obj)) { obj.forEach(v => collectDiscriminatorMappingKeys(v, result, depth + 1, maxDepth)); return result; }
  if (obj.discriminator?.mapping) {
    // Skip discriminators using JSON Schema $defs refs (#/$defs/...) — these are
    // internal to sub-schemas and are not promoted by bundleSpec into OpenAPI
    // component schemas, so hey-api cannot generate correct zod literals for them.
    const usesJsonSchemaDefs = Object.values(obj.discriminator.mapping).some(v => typeof v === 'string' && v.startsWith('#/$defs/'));
    if (!usesJsonSchemaDefs) {
      for (const key of Object.keys(obj.discriminator.mapping)) result.add(key);
    }
  }
  for (const val of Object.values(obj)) collectDiscriminatorMappingKeys(val, result, depth + 1, maxDepth);
  return result;
}

/**
 * Validate that a generated zod.gen.ts file uses discriminator mapping keys
 * as literals — not hoisted $defs schema names (e.g. "shape_Circle").
 * Throws with a descriptive error if any mapping key is missing from the output.
 *
 * @param {Object} bundledSpec - fully dereferenced spec object
 * @param {string} zodGenPath - absolute path to the generated zod.gen.ts
 */
function validateDiscriminatorLiterals(bundledSpec, zodGenPath) {
  const mappingKeys = collectDiscriminatorMappingKeys(bundledSpec);
  if (mappingKeys.size === 0) return;

  const zodGen = readFileSync(resolvePath(zodGenPath), 'utf8');
  const missing = [];
  for (const key of mappingKeys) {
    // hey-api may emit z.literal('key') or z.enum(['key']); check for the quoted value
    if (!zodGen.includes(`'${key}'`)) missing.push(key);
  }
  if (missing.length > 0) {
    throw new Error(
      `Discriminator mapping keys missing from generated zod output: ${missing.join(', ')}\n` +
      `This indicates hey-api used hoisted $defs schema names instead of mapping keys.\n` +
      `Check that bundleSpec ran correctly before passing the spec to @hey-api/openapi-ts.`
    );
  }
}


/**
 * Patch the domain index.ts barrel to add value exports for named enum consts.
 * hey-api generates type-only re-exports and won't include our appended consts,
 * so consumers importing from the package entry point would get nothing.
 *
 * @param {string} domainIndexPath - absolute path to the domain's index.ts
 * @param {{ name: string }[]} namedEnums
 */
function patchDomainBarrelForNamedEnums(domainIndexPath, namedEnums) {
  const existing = readFileSync(resolvePath(domainIndexPath), 'utf8');
  const newNames = namedEnums.map(e => e.name).filter(name => !new RegExp(`\\b${name}\\b`).test(existing));
  if (newNames.length === 0) return;
  writeFileSync(domainIndexPath, existing.trimEnd() + `\nexport { ${newNames.join(', ')} } from './types.gen';\n`);
}

/**
 * Append named enum const exports to types.gen.ts in hey-api javascript-enum format.
 * Emits:
 *   export const FooBar = { VALUE_ONE: 'value_one', ... } as const;
 *   export type FooBar = (typeof FooBar)[keyof typeof FooBar];
 *
 * @param {string} typesGenPath - absolute path to the generated types.gen.ts
 * @param {{ name: string, values: string[] }[]} namedEnums
 */
function patchTypesGenForNamedEnums(typesGenPath, namedEnums) {
  const toConstKey = v => String(v).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const existing = readFileSync(resolvePath(typesGenPath), 'utf8');
  const newEnums = namedEnums.filter(({ name }) => !existing.includes(`export const ${name} =`));
  if (newEnums.length === 0) return;
  const blocks = newEnums.map(({ name, values }) => {
    const entries = values.map(v => `  ${toConstKey(v)}: '${v}'`).join(',\n');
    return `export const ${name} = {\n${entries},\n} as const;\nexport type ${name} = (typeof ${name})[keyof typeof ${name}];`;
  });
  writeFileSync(typesGenPath, existing.trimEnd() + '\n\n' + blocks.join('\n\n') + '\n');
}

/**
 * Patch a domain's index.ts barrel to re-export Annotations.
 * This is called by generateAnnotationsAndPolicies when a domain index already exists.
 * Exported for testing.
 *
 * @param {string} domainIndexPath - absolute path to the domain's index.ts
 */
function patchDomainBarrelForAnnotations(domainIndexPath) {
  const existing = readFileSync(resolvePath(domainIndexPath), 'utf8');
  writeFileSync(domainIndexPath, existing.trimEnd() + `\nexport { Annotations } from './annotations.js';\n`);
}

// ── Rules client generation ──────────────────────────────────────────────────

/**
 * Convert a graph input type string to its TypeScript equivalent.
 */
function schemaTypeToTs(type) {
  if (type === 'integer' || type === 'number') return 'number';
  if (type === 'boolean') return 'boolean';
  if (type === 'string') return 'string';
  if (type === 'array') return 'unknown[]';
  return 'unknown';
}

/**
 * Reconstruct a nested TypeScript object type from flat graph input paths.
 *
 * The graph declares inputs as a flat map of JSONPaths, and this is the only
 * thing that tells a consumer what `evaluate()` expects. So it has to agree
 * with the payload exactly: a `[]` segment is an array, and a path with no
 * children is a scalar of its declared type.
 *
 *   $.notice.status          → { notice?: { status?: string } }
 *   $.members[].dateOfBirth  → { members?: Array<{ dateOfBirth?: string }> }
 *   $.asOfDate               → { asOfDate?: string }
 *
 * Paths arrive in no particular order and a collection is usually declared
 * both as itself and by its sub-fields (`$.members[]` and `$.members[].id`),
 * so nodes are merged as they are inserted rather than assuming either comes
 * first.
 */
function buildInputType(graphInputs) {
  const root = { fields: new Map() };

  // Insert each declared path into a tree, creating nodes as needed. `array`
  // marks a node whose value is a list; `type` is set only on a leaf.
  for (const [path, spec] of Object.entries(graphInputs ?? {})) {
    const segments = path.slice(2).split('.').filter(Boolean);
    let node = root;

    segments.forEach((segment, index) => {
      const isArray = segment.endsWith('[]');
      const name = isArray ? segment.slice(0, -2) : segment;

      if (!node.fields.has(name)) node.fields.set(name, { fields: new Map() });
      const child = node.fields.get(name);
      if (isArray) child.array = true;

      // A leaf carries the declared type. An array declared without sub-fields
      // is a leaf too, but its element type is unknown rather than its own.
      if (index === segments.length - 1 && !isArray) child.type = spec?.type;
      node = child;
    });
  }

  const render = (node, depth) => {
    const pad = '  '.repeat(depth + 1);
    // No children means a scalar, so use the declared type. An array with no
    // children has element type `unknown` — `unknown[]` rather than `{}[]`.
    const element = node.fields.size
      ? `{\n${[...node.fields]
          .map(([name, child]) => `${pad}  ${name}?: ${render(child, depth + 1)};`)
          .join('\n')}\n${pad}}`
      : node.array ? 'unknown' : schemaTypeToTs(node.type);

    return node.array ? `Array<${element}>` : element;
  };

  // The root is an object even when a ruleset declares no inputs — falling
  // through to the scalar branch would type it `unknown` and reject `{}`.
  return root.fields.size ? render(root, -1) : '{}';
}

/**
 * A fact's name as a TypeScript property key: bare when it is an identifier,
 * quoted otherwise. A grouped fact (`quote.shipping`) and a per-item fact
 * (`parcels[].overweight`) are not identifiers.
 */
function propertyKey(factName) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(factName) ? factName : `'${factName}'`;
}

/**
 * The TypeScript type of a fact's value. A per-item fact has one value per
 * item, null where the item is unresolved, and one list per outer item for
 * each enclosing list: `reviewMonths[].qualifies` is `Array<boolean | null>`.
 */
function factValueType(factName, fact) {
  let tsType = fact?.type ? schemaTypeToTs(fact.type) : 'unknown';
  if (tsType === 'unknown') return tsType;
  for (let i = factName.split('[].').length - 1; i > 0; i--) tsType = `Array<${tsType} | null>`;
  return tsType;
}

/**
 * Build a TypeScript result type from graph outputs, using FactNode<T> for each fact.
 */
function buildResultType(graph) {
  const lines = [];
  for (const factName of graph.outputs ?? []) {
    lines.push(`  ${propertyKey(factName)}: FactNode<${factValueType(factName, graph.facts?.[factName])}>;`);
  }
  lines.push(`  nodes: Record<string, FactNode<unknown>>;`);
  return `{\n${lines.join('\n')}\n}`;
}

/**
 * Generate rules.ts and rules-types.gen.ts for all graph files found in specsDir,
 * grouped by domain. Patches the domain index.ts barrel if it exists.
 *
 * @param {string} specsDir  - directory containing compiled *-graph.yaml files
 * @param {string} outputDir - directory containing generated domain client folders
 */
function generateRules(specsDir, outputDir) {
  const graphFiles = readdirSync(specsDir, { recursive: true })
    .filter(f => (typeof f === 'string' ? f : f.toString()).endsWith('-graph.yaml'));

  // Group graphs by domain
  const byDomain = new Map();
  for (const file of graphFiles) {
    const content = yaml.load(readFileSync(join(specsDir, file), 'utf8'));
    if (!content?.domain || !content?.ruleset) continue;
    if (!byDomain.has(content.domain)) byDomain.set(content.domain, []);
    byDomain.get(content.domain).push(content);
  }

  for (const [domain, graphs] of byDomain) {
    const domainDir = join(outputDir, domain);
    if (!existsSync(domainDir)) continue;

    const pascal = s => s.charAt(0).toUpperCase() + s.slice(1);

    // Collect all type names across rulesets for barrel patching
    const allTypeNames = [];

    // Build rules-types.gen.ts
    const typeLines = [`import type { FactNode } from '@codeforamerica/blueprint-rules-engine';`];
    for (const graph of graphs) {
      const p = pascal(graph.ruleset);
      const inputsType = buildInputType(graph.inputs);
      const resultType = buildResultType(graph);
      typeLines.push(`\nexport type ${p}Inputs = ${inputsType};\n`);
      typeLines.push(`export type ${p}Result = ${resultType};\n`);
      allTypeNames.push(`${p}Inputs`, `${p}Result`);
    }
    writeFileSync(join(domainDir, 'rules-types.gen.ts'), typeLines.join('\n'));

    // Build rules.ts
    const typeImports = allTypeNames.join(', ');
    const ruleEntries = graphs.map(graph => {
      const p = pascal(graph.ruleset);
      const graphJson = JSON.stringify(graph);
      const outputProps = (graph.outputs ?? []).map(factName => {
        return `      ${propertyKey(factName)}: nodes['${factName}'] as FactNode<${factValueType(factName, graph.facts?.[factName])}>`;
      }).join(',\n');
      return [
        `  ${graph.ruleset}: { evaluate: (inputs: ${p}Inputs): ${p}Result => {`,
        `    const nodes = evaluate(${graphJson}, inputs);`,
        `    return {\n${outputProps},\n      nodes,\n    };`,
        `  } }`,
      ].join('\n');
    });
    const rulesContent = [
      `import { evaluate } from '@codeforamerica/blueprint-rules-engine';`,
      `import type { FactNode } from '@codeforamerica/blueprint-rules-engine';`,
      `import type { ${typeImports} } from './rules-types.gen.js';`,
      ``,
      `export const Rules = {`,
      ruleEntries.join(',\n'),
      `};`,
      ``,
    ].join('\n');
    writeFileSync(join(domainDir, 'rules.ts'), rulesContent);

    // Patch domain barrel if it exists
    const indexPath = join(domainDir, 'index.ts');
    if (existsSync(indexPath)) {
      const existing = readFileSync(indexPath, 'utf8');
      const additions = [
        `export { Rules } from './rules.js'`,
        `export type { ${allTypeNames.join(', ')} } from './rules-types.gen.js'`,
      ].filter(line => !existing.includes(line));
      if (additions.length > 0) {
        writeFileSync(indexPath, existing.trimEnd() + '\n' + additions.map(l => l + ';\n').join(''));
      }
    }

    console.log(`  ✓ Generated ${domain}/rules.ts and ${domain}/rules-types.gen.ts`);
  }
}

// Export for testing
export { parseArgs, createOpenApiTsConfig, exec, resolveOpenApiTsBin, domainToAnnotationExportName, generateAnnotationsAndPolicies, generateRules, buildInputType, collectNullableFieldNames, patchZodGenForNullable, collectDiscriminatorMappingKeys, validateDiscriminatorLiterals, patchTypesGenForNamedEnums, patchDomainBarrelForNamedEnums, patchDomainBarrelForAnnotations };
export { collectNamedEnumDefs } from './collect-named-enum-defs.js';

// Run main function only if this is the entry point
if (import.meta.url === `file://${realpathSync(process.argv[1])}`) {
  main().catch(err => {
    console.error('\nError:', err.message);
    process.exit(1);
  });
}
