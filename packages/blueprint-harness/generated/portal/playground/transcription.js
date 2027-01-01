var BlueprintDemo = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // packages/transcription/demos/index.js
  var index_exports = {};
  __export(index_exports, {
    demos: () => demos
  });

  // packages/blueprint-core/src/ref-lookup.js
  function splitRef(ref) {
    const hashIdx = ref.indexOf("#");
    return hashIdx === -1 ? { file: ref, pointer: "" } : { file: ref.slice(0, hashIdx), pointer: ref.slice(hashIdx + 1) };
  }
  function normalizeRefPath(file, fromPath = null) {
    const wanted = file.replace(/^\.\//, "");
    if (!fromPath?.includes("/")) return wanted;
    const fromDir = fromPath.slice(0, fromPath.lastIndexOf("/") + 1);
    return (fromDir + wanted).split("/").reduce((parts, part) => {
      if (part === "..") parts.pop();
      else if (part !== ".") parts.push(part);
      return parts;
    }, []).join("/");
  }
  function pointerInto(content, pointer2) {
    let node = content;
    for (const segment of pointer2.split("/").filter(Boolean)) {
      if (node === null || typeof node !== "object") return void 0;
      node = node[segment];
    }
    return node;
  }
  function indexByRelativePath(entries) {
    const index = /* @__PURE__ */ new Map();
    for (const entry of entries) {
      const key = entry.relativePath ?? entry.path;
      if (!key) continue;
      const content = entry.content ?? entry.spec;
      if (content !== void 0 && !index.has(key)) index.set(key, content);
    }
    return index;
  }
  function followRef(ref, byRelativePath, fromPath = null) {
    const { file, pointer: pointer2 } = splitRef(ref);
    if (!file) return null;
    const wanted = file.replace(/^\.\//, "");
    const joined = normalizeRefPath(file, fromPath);
    const candidates = [joined, wanted, wanted.replace(/^(\.\.\/)+/, "")];
    const relativePath = candidates.find((c) => byRelativePath.has(c));
    if (relativePath === void 0) return null;
    const content = byRelativePath.get(relativePath);
    const node = pointerInto(content, pointer2);
    return node === void 0 ? null : { node, content, relativePath };
  }
  function relativeFile(from, to) {
    const fromDir = from.split("/").slice(0, -1);
    const target = to.split("/");
    let shared = 0;
    while (shared < fromDir.length && shared < target.length - 1 && fromDir[shared] === target[shared]) shared++;
    const up = fromDir.slice(shared).map(() => "..");
    return [...up.length ? up : ["."], ...target.slice(shared)].join("/");
  }

  // packages/blueprint-core/src/contract-types.js
  var CONTRACT_TYPES = {
    openapi: { description: "An API: its endpoints, and the resources they read and change, in OpenAPI.", suffix: "-openapi.yaml", domain: "required", definesDomain: true },
    asyncapi: { description: "The events a domain sends and receives, in AsyncAPI.", suffix: "-asyncapi.yaml", domain: "required", definesDomain: true },
    // An Arazzo scenario: a sequence of calls toward a goal, which runs as a test
    // and draws a sequence diagram. It declares its domain in info.x-domain, as
    // OpenAPI does — a flow across domains declares the one that owns it.
    arazzo: { description: "A scenario: API calls in order toward a goal, in Arazzo, which runs as a test.", suffix: ".arazzo.yaml", domain: "required" },
    // A document with no machines is a library — guards and procedures any
    // domain inherits through `extends` — and is shared; see requiresDomain.
    "state-machine": { description: "A resource's states, and what it does when acted on or when an event arrives.", schema: "state-machine-schema.yaml", suffix: "-state-machine.yaml", authored: true, domain: "required" },
    rules: { description: "Decisions a domain makes, such as whether something qualifies, worked out from what it's given.", schema: "rules-schema.yaml", suffix: "-rules.yaml", authored: true, domain: "required", definesDomain: true },
    "rules-examples": { description: "Example inputs for a domain's rules, to try them on and see what they decide.", schema: "rules-examples-schema.yaml", suffix: "-rules-examples.yaml", domain: "required" },
    graph: { description: "A domain's rules compiled for tools to run, worked out from its rules.", schema: "graph-schema.yaml", suffix: "-graph.yaml", domain: "required" },
    compositions: { description: "Views that bring several resources together, read and changed as one.", schema: "compositions-schema.yaml", suffix: "-compositions.yaml", authored: true, domain: "required" },
    annotations: { description: "Notes on a domain's fields, operations and states, such as the policies behind them.", schema: "annotations-schema.yaml", suffix: "-annotations.yaml", aliases: ["-annotations-docs.yaml"], authored: true, domain: "required" },
    // Registries are generic: core knows the format, not which types exist. A
    // type like 'policies' is declared by the contracts that need it.
    registry: { description: "A named list of entries that other contracts cite, such as policies.", schema: "registry-schema.yaml", domain: "required" },
    "sla-types": { description: "Deadlines a domain's work must meet, such as how many days a record may stay in a state.", schema: "sla-types-schema.yaml", suffix: "-sla-types.yaml", authored: true, domain: "required" },
    metrics: { description: "Measures worked out from a domain's resources, such as how many records are in each state.", schema: "metrics-schema.yaml", suffix: "-metrics.yaml", authored: true, domain: "required" },
    // A domain's own resource schemas, or a building block several share.
    schema: { description: "Definitions of resources, or parts several domains share, in JSON Schema.", suffix: "-schema.yaml", domain: "optional" },
    "mock-data": { description: "Sample resources the mock server starts with.", suffix: "-mock-data.yaml", domain: "required" },
    config: { description: "Entries a domain's API serves that a deploy adds, such as a list of queues.", schema: "config-schema.yaml", suffix: "-config.yaml", domain: "required" },
    // Carries `actions:` to apply. One that still carries a `config:` block of
    // settings is an overlay too, so the build can say those settings now go
    // in the set's blueprint.yaml (build/settings.js).
    overlay: { description: "Changes applied to other contracts as they're built.", suffix: "-overlay.yaml", domain: "none" },
    components: { description: "Parts of an API, such as resource schemas and parameters, kept in a file of their own.", domain: "none" },
    // A package's blueprint.yaml: its sources and the URL prefix its files are
    // known by. It describes the package, and is no contract of it.
    package: { description: "Describes a package: where its contracts are, the settings a project can give it, and what it adds to the build.", schema: "blueprint-schema.yaml", domain: "none" },
    // A contract following a schema a package declares, not one of the
    // framework's: the assistant's profile, say. Its $schema names that schema
    // by URL, which says what kind of contract it is. It belongs to a domain an
    // OpenAPI or rules document defines, as a state machine does.
    custom: { description: "A contract following a schema a package defines, which its own schema describes.", domain: "required" }
  };
  function isDeprecated(content) {
    return content?.info?.["x-status"] === "deprecated";
  }
  function extractDomain(content) {
    return content?.info?.["x-domain"] ?? content?.domain ?? null;
  }
  function extractApi(content) {
    return content?.info?.["x-api"] ?? null;
  }
  var BY_SCHEMA = new Map(
    Object.entries(CONTRACT_TYPES).filter(([, def]) => def.schema).map(([type, def]) => [def.schema, type])
  );
  var BY_SUFFIX = Object.entries(CONTRACT_TYPES).flatMap(([type, def]) => [def.suffix, ...def.aliases ?? []].filter(Boolean).map((s) => [s, type])).sort(([a], [b]) => b.length - a.length);
  function fileNameOf(path, suffix) {
    if (typeof path !== "string") return "";
    const segments = path.replace(/[/\\]+$/, "").split(/[/\\]/);
    const name = segments[segments.length - 1];
    if (suffix && name.endsWith(suffix)) return name.slice(0, -suffix.length);
    return name;
  }
  function isAdapter(type, content) {
    return (type === "openapi" || type === "asyncapi") && content?.["x-relationship"]?.type === "external";
  }
  function protocolsOf(type, content) {
    if (type === "openapi") return ["http"];
    if (type !== "asyncapi") return [];
    const declared = Object.values(content?.servers ?? {}).map((server) => String(server?.protocol ?? "").toLowerCase().replace(/^(ws|http)s$/, "$1")).filter(Boolean);
    return [...new Set(declared)].sort();
  }

  // packages/blueprint-core/src/indexes.js
  var ENDPOINT_METHODS = ["get", "post", "put", "patch", "delete"];
  var openapiDocs = (docs) => docs.filter((d) => d.type === "openapi");
  function schemaIndexOf(entries) {
    const byContext = /* @__PURE__ */ new Map();
    for (const [context, name, entry] of entries) {
      if (!byContext.has(context)) byContext.set(context, /* @__PURE__ */ new Map());
      const byName = byContext.get(context);
      if (!byName.has(name)) byName.set(name, entry);
    }
    return {
      get: (context, name) => byContext.get(context)?.get(name),
      has: (context, name) => Boolean(byContext.get(context)?.has(name)),
      names: (context) => [...byContext.get(context)?.keys() ?? []]
    };
  }
  function buildRelationshipIndex(docs) {
    const index = /* @__PURE__ */ new Map();
    for (const doc of openapiDocs(docs)) {
      for (const [path, pathItem] of Object.entries(doc.content?.paths ?? {})) {
        for (const method of ENDPOINT_METHODS) {
          const rel = pathItem?.[method]?.["x-relationship"];
          if (!rel?.type || rel.type === "fk") continue;
          if (!rel.domain || !rel.id) continue;
          const key = [rel.type, rel.domain, rel.resource, rel.id].filter(Boolean).join(":");
          if (!index.has(key)) index.set(key, { path, method, file: doc.relativePath ?? null, domain: doc.domain ?? null });
        }
      }
    }
    return index;
  }

  // packages/blueprint-core/src/attachment.js
  function apisOf(docs, domain) {
    return docs.filter((doc) => doc.type === "openapi" && (doc.domain ?? extractDomain(doc.content)) === domain && !isDeprecated(doc.content));
  }
  function governedResource(docs, domain, object) {
    const hits = [];
    for (const api of apisOf(docs, domain)) {
      for (const resource of api.model.resources) {
        if (resource.name === object) hits.push({ api, resource });
      }
    }
    if (hits.length > 1) {
      throw new Error(
        `The ${object} state machine in domain "${domain}" matches ${hits.length} resources (${hits.map(({ api, resource }) => `${resource.paths.item} in ${api.relativePath ?? api.path}`).join("; ")}). A state machine governs one resource.`
      );
    }
    return hits[0] ?? null;
  }
  function declaredResource(docs, domain, names, subject) {
    const found = [];
    for (const name of new Set(names)) {
      const hits = [];
      for (const api of apisOf(docs, domain)) {
        for (const resource of api.model.resources) {
          if (resource.parent === null && resource.name === name) hits.push({ api, resource });
        }
      }
      if (hits.length > 1) {
        throw new Error(`${subject} names resource "${name}", which ${hits.length} documents in domain "${domain}" declare.`);
      }
      if (hits.length === 1) found.push(hits[0]);
    }
    const documents = new Set(found.map(({ api }) => api));
    if (documents.size > 1) {
      throw new Error(`${subject} names resources in ${documents.size} OpenAPI documents of domain "${domain}"; a compositions document's resources are declared in one.`);
    }
    return found[0] ?? null;
  }

  // packages/blueprint-core/src/openapi/utils.js
  function extractRefName(ref) {
    if (typeof ref !== "string") return null;
    const hash = ref.indexOf("#");
    if (hash === -1) return null;
    const segments = ref.slice(hash + 1).split("/").filter(Boolean);
    return segments[segments.length - 1] ?? null;
  }
  function extractPathParams(path) {
    return (path.match(/\{([^}]+)\}/g) || []).map((m) => m.slice(1, -1));
  }
  function buildParameterIndex(yamlFiles) {
    const index = /* @__PURE__ */ new Map();
    for (const { spec } of yamlFiles) {
      if (!spec?.components?.parameters) continue;
      for (const [key, paramDef] of Object.entries(spec.components.parameters)) {
        if (paramDef?.name && !index.has(paramDef.name)) {
          index.set(paramDef.name, `#/components/parameters/${key}`);
        }
      }
    }
    return index;
  }
  function inferTagFromPath(path) {
    const seg = path.split("/").find((s) => s && !s.startsWith("{")) ?? "Other";
    return seg.replace(/-./g, (m) => " " + m[1].toUpperCase()).replace(/^./, (m) => m.toUpperCase());
  }
  function buildPathEntry(path, method, operation2, paramIndex = /* @__PURE__ */ new Map(), xRelationship = null) {
    const paramNames = extractPathParams(path);
    const parameters = paramNames.map((name) => {
      const ref = paramIndex.get(name);
      return ref ? { $ref: ref } : { name, in: "path", required: true, schema: { type: "string" } };
    });
    const op = { ...operation2, tags: operation2.tags?.length ? operation2.tags : [inferTagFromPath(path)] };
    if (xRelationship) op["x-relationship"] = xRelationship;
    const entry = {};
    if (parameters.length > 0) entry.parameters = parameters;
    entry[method] = op;
    return entry;
  }
  function toPascalCase(name) {
    return name.split(/[-_]+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  }
  function extractIndividualResources(examples) {
    const resources = [];
    for (const [key, value] of Object.entries(examples)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      if (isListResponse(value)) {
        console.warn(`Example "${key}" is a list response, not a record, so it is left out of the examples.`);
        continue;
      }
      if (!value.id) {
        console.warn(`Example "${key}" has no id, so it is left out of the examples.`);
        continue;
      }
      resources.push({ key, name: key, data: value });
    }
    resources.sort((a, b) => a.key.localeCompare(b.key));
    return resources;
  }
  function isListResponse(value) {
    return Array.isArray(value.items) && ["total", "limit", "offset"].every((field) => field in value);
  }

  // packages/blueprint-core/src/schema-values.js
  var DESCRIBING = /* @__PURE__ */ new Set(["const", "title", "description"]);
  function valuesOf(schema) {
    if (!schema || typeof schema !== "object") return null;
    if (Array.isArray(schema.enum)) return schema.enum.map((value) => ({ value }));
    const { oneOf } = schema;
    if (!Array.isArray(oneOf) || oneOf.length === 0) return null;
    const one = (item) => item && typeof item === "object" && "const" in item && Object.keys(item).every((key) => DESCRIBING.has(key));
    if (!oneOf.every(one)) return null;
    return oneOf.map((item) => ({ value: item.const, ...item.description ? { description: String(item.description).trim() } : {} }));
  }
  var valueList = (schema) => valuesOf(schema)?.map(({ value }) => value) ?? null;
  var escape = (segment) => String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
  function schemaValues(content) {
    const schemas = {};
    const walk = (node, pointer2) => {
      if (Array.isArray(node)) {
        node.forEach((item, i) => walk(item, `${pointer2}/${i}`));
        return;
      }
      if (!node || typeof node !== "object") return;
      const values = valuesOf(node);
      if (values) {
        schemas[pointer2] = { values };
        return;
      }
      for (const [key, value] of Object.entries(node)) walk(value, `${pointer2}/${escape(key)}`);
    };
    walk(content, "#");
    return schemas;
  }

  // packages/blueprint-core/src/rules.js
  function expandInputs(inputsMap, resolve = () => null) {
    const result = {};
    for (const [inputName, schema] of Object.entries(inputsMap || {})) {
      expandSchema(`$.${inputName}`, schema, result, resolve);
    }
    return result;
  }
  function expandSchema(prefix, schema, result, resolve = () => null, seen = /* @__PURE__ */ new Set()) {
    if (!schema) return;
    if (schema.$ref) {
      if (seen.has(schema.$ref)) {
        result[prefix] = { type: "object", description: `Recursive reference to ${schema.$ref}` };
        return;
      }
      const target = resolve(schema.$ref);
      if (!target || typeof target !== "object" || Object.keys(target).length === 0) {
        result[prefix] = { type: "object" };
        return;
      }
      const { $ref: _ref, ...siblings } = schema;
      const merged = { ...target, ...siblings };
      expandSchema(prefix, merged, result, resolve, /* @__PURE__ */ new Set([...seen, schema.$ref]));
      return;
    }
    if (schema.type === "object") {
      if (schema.properties) {
        for (const [field, fieldSchema] of Object.entries(schema.properties)) {
          expandSchema(`${prefix}.${field}`, fieldSchema, result, resolve, seen);
        }
      } else {
        const node2 = { type: "object" };
        if (schema.description) node2.description = schema.description;
        result[prefix] = node2;
      }
      return;
    }
    if (schema.type === "array") {
      const arrayPath = `${prefix}[]`;
      const node2 = { type: "array" };
      if (schema.description) node2.description = schema.description;
      result[arrayPath] = node2;
      const items = schema.items?.$ref && !seen.has(schema.items.$ref) ? resolve(schema.items.$ref) ?? schema.items : schema.items;
      const itemSeen = schema.items?.$ref ? /* @__PURE__ */ new Set([...seen, schema.items.$ref]) : seen;
      if (items?.properties) {
        for (const [field, fieldSchema] of Object.entries(items.properties)) {
          expandSchema(`${arrayPath}.${field}`, fieldSchema, result, resolve, itemSeen);
        }
      }
      return;
    }
    const node = {};
    if (schema.type) node.type = schema.type;
    if (schema.description) node.description = schema.description;
    if (schema.default !== void 0) node.default = schema.default;
    const values = valueList(schema);
    if (values) node.enum = values;
    if (schema.format) node.format = schema.format;
    result[prefix] = node;
  }
  function extractDeps(expression, inputPaths, factPaths) {
    const deps = [];
    const seen = /* @__PURE__ */ new Set();
    function add(dep) {
      if (!seen.has(dep)) {
        seen.add(dep);
        deps.push(dep);
      }
    }
    for (const inputPath of inputPaths) {
      const withoutDollar = inputPath.slice(2);
      if (/\[\]\.[a-zA-Z]/.test(withoutDollar)) continue;
      const celRef = withoutDollar.replace(/\[\]$/, "");
      if (containsPathRef(expression, celRef)) {
        add(inputPath);
      }
    }
    for (const factPath of factPaths) {
      if (containsPathRef(expression, factPath)) {
        add(factPath);
      }
    }
    return deps;
  }
  function containsPathRef(expression, celRef) {
    const escaped = celRef.replace(/\./g, "\\.").replace(/\[/g, "\\[").replace(/\]/g, "\\]");
    return new RegExp(`(?<![a-zA-Z0-9$_.])${escaped}(?![a-zA-Z0-9_])`, "u").test(expression);
  }
  function listFactOf(factPath) {
    const at = factPath.lastIndexOf("[].");
    return at < 0 ? null : factPath.slice(0, at);
  }
  function perItemDeps(factPath, expression, direct, decls) {
    const deps = [];
    const onItems = (list) => Object.keys(decls).filter((p) => p.startsWith(`${list}[].`));
    const readsList = (list) => {
      deps.push(list);
      if (decls[list]?.as) deps.push(...onItems(list));
    };
    for (const dep of direct) if (decls[dep]?.as) deps.push(...onItems(dep));
    for (let list = listFactOf(factPath); list; list = listFactOf(list)) {
      deps.push(list);
      const as = decls[list]?.as;
      if (!as) continue;
      for (const itemFact of onItems(list)) {
        const name = itemFact.slice(list.length + 3);
        if (name.includes("[].") || itemFact === factPath) continue;
        if (containsPathRef(expression, `${as}.${name}`)) readsList(itemFact);
      }
    }
    return deps.filter((d) => d !== factPath);
  }
  function compileRuleset(domain, rulesetName, ruleset, resolve = () => null) {
    const expandedInputs = expandInputs(ruleset.inputs || {}, resolve);
    const inputPaths = Object.keys(expandedInputs);
    const facts = {};
    const dependencies = {};
    const factPaths = (ruleset.facts || []).map((f) => f.path);
    const namedFacts = factPaths.filter((p) => !p.includes("[]"));
    const decls = Object.fromEntries((ruleset.facts || []).map((f) => [f.path, f]));
    for (const factDecl of ruleset.facts || []) {
      const { path: factPath, expression, description, type, as } = factDecl;
      const node = { expression };
      if (as) node.as = as;
      if (type) {
        const typeStr = typeof type === "object" ? type.type : type;
        if (typeStr) node.type = typeStr;
      }
      if (description) node.description = description;
      facts[factPath] = node;
      const direct = extractDeps(expression, inputPaths, namedFacts.filter((n) => n !== factPath));
      const deps = [.../* @__PURE__ */ new Set([...direct, ...perItemDeps(factPath, expression, direct, decls)])];
      if (deps.length > 0) {
        dependencies[factPath] = deps;
      }
    }
    const outputs = ruleset.outputs && Object.keys(ruleset.outputs).length > 0 ? Object.keys(ruleset.outputs) : factPaths.slice(-1);
    const constants = Object.fromEntries(Object.entries(ruleset.constants ?? {}).map(([name, p]) => [
      name,
      { value: p.value, ...p.type ? { type: p.type } : {}, ...p.description ? { description: p.description } : {} }
    ]));
    const formatVersion = factPaths.some((p) => p.includes("[]")) || (ruleset.facts || []).some((f) => f.as) ? "1.1" : "1.0";
    return {
      $schema: "https://contracts.codeforamerica.org/core/schemas/graph-schema.yaml",
      formatVersion,
      domain,
      ruleset: rulesetName,
      outputs,
      inputs: expandedInputs,
      ...Object.keys(constants).length ? { constants } : {},
      facts,
      dependencies
    };
  }
  function rulesetEndpointPath(rulesetName, ruleset) {
    return ruleset?.endpoint?.path ?? null;
  }
  function generateRulesApi(domain, rulesDoc) {
    const paths = {};
    const schemas = {};
    for (const [rulesetName, ruleset] of Object.entries(rulesDoc.rulesets || {})) {
      const endpointPath = rulesetEndpointPath(rulesetName, ruleset);
      if (!endpointPath) continue;
      const pascal2 = toPascalCase(rulesetName);
      const requestSchemaName = `${pascal2}Request`;
      const responseSchemaName = `${pascal2}Response`;
      const lastSegment = endpointPath.split("/").filter(Boolean).pop();
      const operationId = toCamelCase(lastSegment);
      const requestProperties = {};
      for (const [inputName, inputSchema] of Object.entries(ruleset.inputs || {})) {
        requestProperties[inputName] = inputSchema;
      }
      paths[endpointPath] = buildPathEntry(endpointPath, "post", {
        summary: `Evaluate ${rulesetName}`,
        operationId,
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: `#/components/schemas/${requestSchemaName}` }
            }
          }
        },
        responses: {
          "200": {
            description: `${rulesetName} evaluation result.`,
            content: {
              "application/json": {
                schema: { $ref: `#/components/schemas/${responseSchemaName}` }
              }
            }
          },
          "400": { $ref: "https://contracts.codeforamerica.org/core/components/responses.yaml#/BadRequest" },
          "500": { $ref: "https://contracts.codeforamerica.org/core/components/responses.yaml#/InternalError" }
        }
      }, /* @__PURE__ */ new Map(), { type: "ruleset", domain, id: rulesetName });
      schemas[requestSchemaName] = {
        type: "object",
        description: `Input data for ${rulesetName} evaluation. All fields are optional \u2014 partial inputs trigger partial evaluation.`,
        properties: requestProperties
      };
      const responseProperties = {};
      for (const [outputName, outputSchema] of Object.entries(ruleset.outputs || {})) {
        responseProperties[outputName] = {
          allOf: [
            { $ref: "https://contracts.codeforamerica.org/core/defs/rules-evaluation.yaml#/$defs/EvaluationFact" },
            { properties: { value: { anyOf: [outputSchema, { type: "null" }] } } }
          ]
        };
      }
      schemas[responseSchemaName] = {
        allOf: [
          { $ref: "https://contracts.codeforamerica.org/core/defs/rules-evaluation.yaml#/$defs/EvaluationResult" },
          { type: "object", required: Object.keys(responseProperties), properties: responseProperties }
        ],
        description: `Evaluation result for ${rulesetName}.`
      };
    }
    if (Object.keys(paths).length === 0) return null;
    return {
      openapi: "3.1.0",
      info: {
        title: `${toPascalCase(domain)} rules`,
        version: String(rulesDoc.version ?? "1.0.0"),
        description: `Evaluation endpoints for the ${domain} rulesets, generated from their rules document.`,
        "x-domain": domain
      },
      paths,
      components: { schemas }
    };
  }
  function generateRulesResults(rulesFiles, resolve = () => null) {
    const graphs = /* @__PURE__ */ new Map();
    const apis = /* @__PURE__ */ new Map();
    for (const { relativePath, doc } of rulesFiles) {
      const domain = doc.domain;
      if (!domain || !doc.rulesets) continue;
      const dir = relativePath.includes("/") ? relativePath.slice(0, relativePath.lastIndexOf("/") + 1) : "";
      for (const [rulesetName, ruleset] of Object.entries(doc.rulesets)) {
        const graph = compileRuleset(domain, rulesetName, ruleset, (ref) => resolve(ref, doc));
        const at = `${dir}${domain}-${rulesetName}-graph.yaml`;
        if (graphs.has(at)) throw new Error(`${domain} defines the ruleset "${rulesetName}" twice, so its compiled graph ${at} would be written twice. Each ruleset is defined once in its domain.`);
        graphs.set(at, graph);
      }
      const api = generateRulesApi(domain, doc);
      if (api) apis.set(relativePath.replace(/\.yaml$/, "-openapi.yaml"), api);
    }
    return { graphs, apis };
  }
  function toCamelCase(str) {
    return str.split("-").map((s, i) => i === 0 ? s : toPascalCase(s)).join("");
  }

  // packages/blueprint-core/src/event-names.js
  function snakeCase(name) {
    return String(name).replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  }
  function eventType(domain, resource, event) {
    return `${domain}.${snakeCase(resource)}.${event}`;
  }
  function expandEmits(machine, domain) {
    if (!machine?.object || !domain) return machine;
    const typeOf2 = (event) => eventType(domain, machine.object, event);
    let changed = false;
    const steps = (list) => Array.isArray(list) ? list.map(step) : list;
    const step = (s) => {
      if (!s || typeof s !== "object") return s;
      const next = { ...s };
      if (typeof next.emit === "string") {
        next.emit = { event: next.emit, type: typeOf2(next.emit) };
        changed = true;
      } else if (next.emit?.event && !next.emit.type) {
        next.emit = { ...next.emit, type: typeOf2(next.emit.event) };
        changed = true;
      }
      if (next.then) next.then = steps(next.then);
      if (next.else) next.else = steps(next.else);
      if (next.do) next.do = steps(next.do);
      if (next.catch?.do) next.catch = { ...next.catch, do: steps(next.catch.do) };
      if (next.when) next.when = Object.fromEntries(Object.entries(next.when).map(([k, v]) => [k, steps(v)]));
      return next;
    };
    const holders = (list) => Array.isArray(list) ? list.map((h) => h?.steps ? { ...h, steps: steps(h.steps) } : h) : list;
    const out = { ...machine };
    for (const key of ["actions", "on", "procedures"]) {
      if (Array.isArray(machine[key])) out[key] = holders(machine[key]);
    }
    return changed ? out : machine;
  }

  // packages/blueprint-core/src/manifest.js
  var FRAMEWORK = "@codeforamerica/blueprint-core";
  var PACKAGE_FILE = "blueprint.yaml";
  var PACKAGES_FOLDER = "packages";
  function urlFrom(manifest, { relativePath, type, content }) {
    if (type === "package") return null;
    const entry = entryFor(manifest, relativePath);
    if (!entry?.url) return null;
    return addressOf(entry.url + within(entry, relativePath), content);
  }
  function packageFrom(manifest, { relativePath }) {
    return entryFor(manifest, relativePath)?.name ?? null;
  }
  function repositoryFrom(manifest, { relativePath, type }) {
    const entry = entryFor(manifest, relativePath);
    if (!entry?.repository) return null;
    const { url, directory } = entry.repository;
    if (type === "package") return { url, path: inRepository(directory, PACKAGE_FILE) };
    const path = within(entry, relativePath);
    if (entry.generated?.includes(path)) return null;
    const sources = entry.sources ?? ["."];
    return { url, path: sources.length === 1 ? inRepository(directory, sources[0], path) : directory };
  }
  var within = (entry, relativePath) => entry.folder === "." ? relativePath : relativePath.slice(entry.folder.length + 1);
  function inRepository(...parts) {
    const path = [];
    for (const part of parts.flatMap((p) => p.split("/"))) {
      if (part === "..") path.pop();
      else if (part && part !== ".") path.push(part);
    }
    return path.join("/");
  }
  function entryFor(manifest, relativePath) {
    if (!manifest || !relativePath) return null;
    let best = null;
    for (const entry of manifest.packages ?? []) {
      const inside = entry.folder === "." || relativePath.startsWith(`${entry.folder}/`);
      if (inside && (!best || entry.folder.length > best.folder.length || best.folder === ".")) best = entry;
    }
    return best;
  }
  function addressOf(pathUrl, content) {
    const id = content?.$id;
    if (!pathUrl || typeof id !== "string") return pathUrl;
    return new URL(id, pathUrl).href;
  }
  function folderIn(relativePath) {
    const parts = relativePath.split("/");
    if (parts[0] !== PACKAGES_FOLDER || parts.length < 3) return ".";
    if (parts[1].startsWith("@")) return parts.length > 3 ? parts.slice(0, 3).join("/") : ".";
    return parts.slice(0, 2).join("/");
  }
  function docIn(docs, packageName, path) {
    return docs.find((doc) => doc.package === packageName && doc.relativePath && pathIn(doc.relativePath) === path);
  }
  function pathIn(relativePath) {
    const folder = folderIn(relativePath);
    return folder === "." ? relativePath : relativePath.slice(folder.length + 1);
  }

  // packages/blueprint-core/src/contract-readers.js
  var CONFIG_METADATA_KEYS = /* @__PURE__ */ new Set(["$schema", "version", "domain"]);
  var ofType = (docs, type) => docs.filter((d) => d.type === type && d.content?.domain);
  function readSlaTypes(docs) {
    return ofType(docs, "sla-types").filter((doc) => doc.content.slaTypes).map((doc) => ({
      domain: doc.content.domain,
      slaTypes: doc.content.slaTypes,
      relativePath: doc.relativePath
    }));
  }
  function readMetrics(docs) {
    return ofType(docs, "metrics").filter((doc) => doc.content.metrics).map((doc) => ({
      domain: doc.content.domain,
      metrics: doc.content.metrics,
      relativePath: doc.relativePath
    }));
  }
  function readConfigs(docs) {
    return ofType(docs, "config").map((doc) => {
      const catalogs = {};
      for (const [key, value] of Object.entries(doc.content)) {
        if (CONFIG_METADATA_KEYS.has(key) || typeof value?.resource !== "string" || !Array.isArray(value.entries)) continue;
        let attached = { apiPath: null, resource: null };
        try {
          attached = governedByPath(docs, doc.content.domain, value.resource);
        } catch {
        }
        catalogs[key] = { resourceName: value.resource, entries: value.entries, ...attached };
      }
      return {
        domain: doc.content.domain,
        version: doc.content.version,
        catalogs,
        relativePath: doc.relativePath
      };
    });
  }
  function readStateMachines(docs) {
    const byRelativePath = indexByRelativePath(docs);
    const machineDocs = docs.filter((d) => d.type === "state-machine" && d.content);
    const isEntry = (d) => (d.content.machines !== void 0 || d.content.object !== void 0) && d.content.domain;
    const results = [];
    for (const doc of machineDocs.filter(isEntry)) {
      const stateMachine = structuredClone(doc.content);
      attachInherited(stateMachine, machineDocs);
      resolveActionSchemas(stateMachine, byRelativePath, doc.relativePath);
      const entry = {
        domain: stateMachine.domain,
        apiSpec: stateMachine.apiSpec ?? null,
        stateMachine,
        relativePath: doc.relativePath
      };
      if (Array.isArray(stateMachine.machines)) {
        stateMachine.machines = stateMachine.machines.map((m) => expandEmits(m, entry.domain));
        for (const machine of stateMachine.machines) {
          if (!machine.object) continue;
          results.push({ ...entry, object: machine.object, ...governedByPath(docs, entry.domain, machine.object), machine });
        }
      } else if (stateMachine.object) {
        results.push({ ...entry, object: stateMachine.object, ...governedByPath(docs, entry.domain, stateMachine.object), machine: stateMachine });
      }
    }
    return results;
  }
  function governed(docs, domain, object) {
    return governedResource(docs, domain, object) ?? { api: null, resource: null };
  }
  function governedByPath(docs, domain, object) {
    const { api, resource } = governed(docs, domain, object);
    return { apiPath: api?.path ?? null, resource };
  }
  function readCompositions(docs) {
    return ofType(docs, "compositions").filter((doc) => doc.content.compositions).map((doc) => {
      const collections = Object.values(doc.content.compositions).map((c) => c?.resource).filter(Boolean);
      const declared = declaredResource(docs, doc.content.domain, collections, doc.relativePath ?? doc.path);
      return {
        domain: doc.content.domain,
        filePath: doc.path,
        relativePath: doc.relativePath,
        apiPath: declared?.api?.path ?? null,
        resource: declared?.resource ?? null
      };
    });
  }
  function readRules(docs) {
    return ofType(docs, "rules").filter((doc) => doc.content.rulesets).map((doc) => ({
      domain: doc.content.domain,
      filePath: doc.path,
      relativePath: doc.relativePath,
      rulesets: Object.entries(doc.content.rulesets).map(([name, ruleset]) => ({ name, endpoint: rulesetEndpointPath(name, ruleset) })).filter(({ endpoint }) => endpoint !== null).map(({ name, endpoint }) => ({ name, path: `/${doc.content.domain}${endpoint}` }))
    }));
  }
  function attachInherited(stateMachine, machineDocs) {
    const { guards, procedures } = inheritedOf(machineDocs);
    if (guards.length) stateMachine._platformGuards = guards;
    if (procedures.length) stateMachine._platformProcedures = procedures;
  }
  var FRAMEWORK_PROCEDURES = "domains/platform/platform-state-machine.yaml";
  function frameworkLibraryOf(machineDocs) {
    return docIn(machineDocs, FRAMEWORK, FRAMEWORK_PROCEDURES) ?? null;
  }
  function inheritedOf(machineDocs) {
    const framework = frameworkLibraryOf(machineDocs);
    return { guards: framework?.content.guards ?? [], procedures: framework?.content.procedures ?? [] };
  }
  function resolveActionSchemas(stateMachine, byRelativePath, fromPath) {
    const target = (ref) => {
      const { file, pointer: pointer2 } = splitRef(ref);
      if (!file) return pointerInto(stateMachine, pointer2);
      return followRef(ref, byRelativePath, fromPath)?.node;
    };
    for (const machine of stateMachine.machines ?? []) {
      for (const action of machine.actions ?? []) {
        const slots = [
          [action.schema, "request", "request"],
          [action.response, "schema", "response"],
          [action.schema, "response", "response"]
        ];
        for (const [holder, key, slot] of slots) {
          const ref = holder?.[key]?.$ref;
          if (typeof ref !== "string") continue;
          const resolved = target(ref);
          if (!resolved) {
            throw new Error(
              `${fromPath ?? "a state machine"} :: ${machine.object}.${action.id} ${slot} declares $ref: "${ref}", which names nothing in the contract set. The unresolved ref would be used as the schema, validating the ${slot} against nothing.`
            );
          }
          holder[key] = resolved;
        }
      }
    }
  }
  function readRegistries(docs) {
    const byDomain = {};
    const definedIn = {};
    for (const doc of docs) {
      if (doc.type !== "registry") continue;
      const type = doc.content?.type;
      const domain = doc.domain ?? extractDomain(doc.content);
      if (typeof type !== "string" || !type || !domain) continue;
      const entries = (byDomain[domain] ??= {})[type] ??= {};
      const seen = definedIn[`${domain}/${type}`] ??= {};
      const where = doc.relativePath ?? doc.path;
      for (const [id, entry] of Object.entries(doc.content.entries ?? {})) {
        if (seen[id] && seen[id] !== where) {
          throw new Error(`Registry entry "${id}" of ${domain}'s "${type}" is defined in both ${seen[id]} and ${where}. Each entry id is defined once.`);
        }
        seen[id] = where;
        entries[id] = entry;
      }
    }
    return byDomain;
  }

  // packages/blueprint-core/src/examples.js
  function buildExamples(docs) {
    const byContext = {};
    for (const doc of docs.filter((d) => d.type === "openapi")) {
      const context = doc.domain ?? extractDomain(doc.content);
      if (!context) continue;
      const name = fileNameOf(doc.path, "-openapi.yaml");
      const schemas = Object.keys(doc.content?.components?.schemas ?? {});
      const { examples, source } = examplesOf(docs, name, context, doc.content);
      const bySchema = byContext[context] ??= {};
      for (const schema of schemas) {
        const records = examplesForSchema(examples, schema, schemas).map((record) => ({ ...record, source }));
        if (records.length || !(schema in bySchema)) bySchema[schema] = records;
      }
    }
    return byContext;
  }
  function examplesForSchema(examples, schema, schemas) {
    const filtered = {};
    for (const [key, value] of Object.entries(examples)) {
      if (!key.startsWith(schema)) continue;
      const longest = schemas.filter((name) => key.startsWith(name)).sort((a, b) => b.length - a.length)[0];
      if (longest === schema) filtered[key] = value;
    }
    return extractIndividualResources(filtered);
  }
  function examplesOf(docs, name, context, spec) {
    const seed = docs.find((doc) => fileNameOf(doc.path) === `${name}.yaml`);
    if (seed) return { examples: seed.content ?? {}, source: "mock-data" };
    const pooled = {};
    for (const doc of docs.filter((d) => d.type === "mock-data" && (d.domain ?? extractDomain(d.content)) === context)) {
      const { domain: _domain, ...records } = doc.content ?? {};
      Object.assign(pooled, records);
    }
    if (Object.keys(pooled).length > 0) return { examples: pooled, source: "mock-data" };
    const inline = spec?.components?.examples ?? {};
    return {
      examples: Object.fromEntries(Object.entries(inline).filter(([, ex]) => ex?.value).map(([key, ex]) => [key, ex.value])),
      source: "inline"
    };
  }

  // packages/blueprint-core/src/openapi/model.js
  function buildApiModel(content) {
    const nodes = /* @__PURE__ */ new Map();
    const resources = [];
    const nodeFor = (segments) => {
      const key = segments.join("/");
      if (nodes.has(key)) return nodes.get(key);
      const parent = segments.length > 2 ? nodeFor(segments.slice(0, -2)) : null;
      const node = createResource(parent, segments.at(-2), unbrace(segments.at(-1)));
      nodes.set(key, node);
      resources.push(node);
      if (parent) parent.children.push(node);
      return node;
    };
    const refOf = (operation2, status) => operation2?.responses?.[status]?.content?.["application/json"]?.schema?.$ref;
    for (const [path, pathItem] of Object.entries(content?.paths ?? {})) {
      const segments = path.split("/").filter(Boolean);
      const items = itemDepth(segments);
      if (items === 0) continue;
      const node = nodeFor(segments.slice(0, items * 2));
      if (items * 2 === segments.length && node.name === null) {
        const ref = [pathItem?.patch, pathItem?.put, pathItem?.get].map((op) => refOf(op, "200")).find((r) => typeof r === "string");
        if (ref) node.name = ref.split("/").pop();
      }
    }
    for (const [path, pathItem] of Object.entries(content?.paths ?? {})) {
      const segments = path.split("/").filter(Boolean);
      const items = itemDepth(segments);
      if (segments.length !== items * 2 + 1 || isParameter(segments.at(-1)) || !pathItem?.get || !pathItem?.post) continue;
      const parent = items > 0 ? nodeFor(segments.slice(0, items * 2)) : null;
      const siblings = parent ? parent.children : resources.filter((r) => r.parent === null);
      if (siblings.some((r) => r.collection.segment === segments.at(-1))) continue;
      const node = createResource(parent, segments.at(-1), null);
      const ref = refOf(pathItem.post, "201");
      if (typeof ref === "string") node.name = ref.split("/").pop();
      resources.push(node);
      if (parent) parent.children.push(node);
    }
    const paths = content?.paths ?? {};
    for (const [path, pathItem] of Object.entries(paths)) {
      const segments = path.split("/").filter(Boolean);
      const items = itemDepth(segments);
      if (items === 0 || segments.length !== items * 2 + 1 || isParameter(segments.at(-1))) continue;
      if (!pathItem?.get || pathItem.post || pathItem.get["x-relationship"]?.type) continue;
      if (Object.keys(paths).some((other) => other.startsWith(`${path}/{`))) continue;
      const parent = nodeFor(segments.slice(0, items * 2));
      if (parent.singletons.some((s) => s.collection.segment === segments.at(-1))) continue;
      const node = createResource(parent, segments.at(-1), null);
      node.singleton = true;
      const ref = [pathItem.patch, pathItem.get].map((op) => refOf(op, "200")).find((r) => typeof r === "string");
      if (ref) node.name = ref.split("/").pop();
      parent.singletons.push(node);
    }
    return { servers: serversOf(content), resources: resources.map(asData) };
  }
  function asData(node) {
    return {
      name: node.name,
      eventName: node.eventName,
      singleton: node.singleton,
      collection: node.collection,
      item: node.item,
      paths: { collection: node.path("collection"), item: node.path("item") },
      parent: node.parent ? node.parent.path("collection") : null,
      children: node.children.map((child) => child.path("collection")),
      singletons: node.singletons.map(asData)
    };
  }
  function createResource(parent, segment, parameter) {
    return {
      name: null,
      get eventName() {
        return this.name ? snakeCase(this.name) : null;
      },
      parent,
      children: [],
      singletons: [],
      singleton: false,
      collection: { segment },
      item: { parameter },
      path(part) {
        const collectionPath = `${this.parent ? this.parent.path("item") : ""}/${this.collection.segment}`;
        if (part === "collection") return collectionPath;
        return this.item.parameter ? `${collectionPath}/{${this.item.parameter}}` : null;
      }
    };
  }
  function itemDepth(segments) {
    let pairs = 0;
    while (pairs * 2 + 1 < segments.length && !isParameter(segments[pairs * 2]) && isParameter(segments[pairs * 2 + 1])) {
      pairs += 1;
    }
    return pairs;
  }
  var isParameter = (segment) => segment.startsWith("{") && segment.endsWith("}");
  var unbrace = (segment) => segment.slice(1, -1);
  function serversOf(content) {
    return (content?.servers ?? []).filter((server) => typeof server?.url === "string").map(({ url }) => ({ url, base: basePathOf(url) }));
  }
  function basePathOf(url) {
    if (url.includes("${")) return "";
    try {
      return new URL(url, "http://relative.invalid").pathname.replace(/\/$/, "");
    } catch {
      return "";
    }
  }

  // packages/blueprint-core/src/doc.js
  var SCHEMA_TYPES = /* @__PURE__ */ new Set(["asyncapi", "schema", "components"]);
  function toDoc({ path, relativePath = null, url = null, package: packageName = null, repository = null, domain = null, type, content }) {
    return Object.freeze({
      path: path ?? relativePath,
      relativePath,
      url,
      // The npm name of the package the file comes from, its identity, as an
      // import names it; null for a file that belongs to none.
      package: packageName,
      // Where the file is in its package's repository, from its package.json;
      // null for a file in no repository, such as one a generator added.
      repository,
      // A domain is only ever declared: info.x-domain, or domain on anything
      // that is not OpenAPI, AsyncAPI or Arazzo.
      domain: domain ?? extractDomain(content),
      // The API within its domain, when it declares one; see extractApi.
      api: type === "openapi" || type === "asyncapi" ? extractApi(content) : null,
      // What the API is reached over; none for an events document. See protocolsOf.
      protocols: protocolsOf(type, content),
      // An API answered outside the contracts, such as the deployment's own service; see isAdapter.
      adapter: isAdapter(type, content),
      type,
      content,
      // Every $ref in it, in the order they're written; see indexRefs.
      refs: indexRefs(content),
      // Its normalized view, or null for a type that has none; see buildModel.
      model: modelOf(type, content)
    });
  }
  function modelOf(type, content) {
    try {
      return buildModel(type, content);
    } catch {
      return null;
    }
  }
  function indexRefs(content) {
    const refs = /* @__PURE__ */ new Map();
    function walk(node) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      for (const [key, value] of Object.entries(node)) {
        if (key === "$ref" && typeof value === "string") {
          const hashIdx = value.indexOf("#");
          const file = hashIdx === 0 ? null : value.slice(0, hashIdx === -1 ? value.length : hashIdx);
          const pointer2 = hashIdx === -1 ? "" : value.slice(hashIdx + 1);
          const external = file !== null;
          const found = external ? void 0 : resolvePointer(content, pointer2);
          const viaFile = !external && found === void 0 ? fileOnTheWay(content, pointer2) : null;
          refs.set(value, {
            ref: value,
            pointer: pointer2,
            external,
            file,
            // The last fragment segment, which is the schema name across every
            // ref form: #/components/schemas/Foo, #/$defs/Foo, and external
            // refs ending in either.
            name: pointer2.split("/").filter(Boolean).pop() ?? null,
            resolved: external || viaFile ? null : found !== void 0,
            target: found ?? null
          });
        }
        walk(value);
      }
    }
    walk(content);
    return [...refs.values()];
  }
  function resolvePointer(root, pointer2) {
    if (!pointer2) return root;
    let node = root;
    for (const rawSegment of pointer2.split("/").filter(Boolean)) {
      const segment = rawSegment.replace(/~1/g, "/").replace(/~0/g, "~");
      if (node === null || typeof node !== "object") return void 0;
      node = node[segment];
    }
    return node;
  }
  function fileOnTheWay(root, pointer2) {
    let node = root;
    for (const rawSegment of pointer2.split("/").filter(Boolean)) {
      if (node === null || typeof node !== "object") return null;
      if (typeof node.$ref === "string" && !node.$ref.startsWith("#")) return node.$ref.split("#")[0];
      node = node[rawSegment.replace(/~1/g, "/").replace(/~0/g, "~")];
    }
    return null;
  }
  function buildModel(type, content) {
    if (type === "openapi") return content && typeof content === "object" ? { ...buildApiModel(content), schemas: schemaValues(content) } : null;
    if (SCHEMA_TYPES.has(type)) return content && typeof content === "object" ? { schemas: schemaValues(content) } : null;
    if (type !== "state-machine") return null;
    if (!content || typeof content !== "object") return null;
    return {
      machines: (content.machines ?? []).map((machine) => ({
        ...machine,
        actions: normalizeStepHolders(machine.actions),
        on: normalizeStepHolders(machine.on),
        procedures: normalizeStepHolders(machine.procedures)
      })),
      procedures: normalizeStepHolders(content.procedures)
    };
  }
  function normalizeStepHolders(holders) {
    if (!Array.isArray(holders)) return [];
    return holders.map((holder) => ({ ...holder, steps: normalizeSteps(holder.steps) }));
  }
  function normalizeSteps(steps) {
    if (!Array.isArray(steps)) return [];
    return steps.map(normalizeStep);
  }
  function normalizeStep(step) {
    if ("if" in step) {
      return {
        kind: "if",
        condition: step.if,
        description: step.description,
        children: [
          { kind: "then", children: normalizeSteps(step.then) },
          ...step.else ? [{ kind: "else", children: normalizeSteps(step.else) }] : []
        ]
      };
    }
    if ("match" in step) {
      return {
        kind: "match",
        on: step.match,
        description: step.description,
        children: Object.entries(step.when ?? {}).map(([value, branchSteps]) => ({
          kind: "case",
          value,
          children: normalizeSteps(branchSteps)
        }))
      };
    }
    if ("forEach" in step) {
      return {
        kind: "forEach",
        ...step.forEach,
        description: step.description,
        children: normalizeSteps(step.do)
      };
    }
    if ("call" in step) {
      const isProcedure = typeof step.call === "string" && !step.call.startsWith("$");
      return {
        kind: "call",
        procedure: isProcedure ? step.call : null,
        request: isProcedure ? null : step.call,
        ...step.runAs ? { runAs: step.runAs } : {},
        description: step.description,
        children: step.catch ? [{ kind: "catch", ...step.catch.to ? { to: step.catch.to } : {}, children: normalizeSteps(step.catch.do) }] : []
      };
    }
    const kind = Object.keys(step)[0] ?? "unknown";
    const body = step[kind];
    if (kind === "emit" && typeof body === "string") return { kind, event: body, children: [] };
    return {
      kind,
      ...body && typeof body === "object" && !Array.isArray(body) ? body : {},
      children: []
    };
  }

  // packages/blueprint-core/src/artifact.js
  var ARTIFACT_VERSION = 2;
  function docsFromArtifact(artifact) {
    if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
      throw new Error("extract(artifact, 'docs'): not an artifact object.");
    }
    if (artifact.artifactVersion !== ARTIFACT_VERSION) {
      throw new Error(
        `extract(artifact, 'docs'): artifact is version ${artifact.artifactVersion ?? "(none)"}, and this version of blueprint-core reads ${ARTIFACT_VERSION}. Rebuild it with blueprint-bundle-contracts.`
      );
    }
    if (!Array.isArray(artifact.docs) || artifact.docs.length === 0) {
      throw new Error("extract(artifact, 'docs'): artifact carries no documents.");
    }
    return artifact.docs.map((doc) => toDoc({ ...doc, url: urlFrom(artifact.manifest, doc), package: packageFrom(artifact.manifest, doc), repository: repositoryFrom(artifact.manifest, doc) }));
  }

  // packages/blueprint-core/src/compositions.js
  var JSON_PATCH_SCHEMA = "https://contracts.codeforamerica.org/core/defs/operations.yaml#/$defs/JsonPatch";
  var LIST_QUERY_PARAMS = [
    { $ref: "./components/parameters.yaml#/SearchQueryParam" },
    { $ref: "./components/parameters.yaml#/LimitParam" },
    { $ref: "./components/parameters.yaml#/OffsetParam" },
    { $ref: "./components/parameters.yaml#/SortParam" }
  ];
  function toKebabCase(s) {
    return s.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
  }
  function deriveStateResourceName(stateConfig) {
    const name = stateConfig?.schema?.name;
    if (!name) return null;
    return {
      defsKey: name,
      kebabName: toKebabCase(name),
      camelKey: name.charAt(0).toLowerCase() + name.slice(1)
    };
  }
  function loadCompanionSchemaEntry(stateConfig) {
    const schema = stateConfig?.schema;
    if (!schema?.name) return null;
    return {
      properties: schema.properties ?? {},
      required: schema.required ?? []
    };
  }
  function generateSectionViewPanelEndpoints(compositionName, endpointPath, sections, paramIndex) {
    const paramNames = extractPathParams(endpointPath);
    const sectionSchemaName = `${toPascalCase(compositionName)}SectionResponse`;
    const parentParams = paramNames.map((name) => {
      const ref = paramIndex.get(name);
      return ref ? { $ref: ref } : { name, in: "path", required: true, schema: { type: "string" } };
    });
    const paths = {};
    for (const [sectionName, sectionConfig] of Object.entries(sections)) {
      const sectionPath = `${endpointPath}/${sectionName}`;
      const operationId = `get${toPascalCase(compositionName)}${toPascalCase(sectionName)}Section`;
      const getOp = {
        summary: `Get ${compositionName} ${sectionName} section panel`,
        operationId,
        parameters: LIST_QUERY_PARAMS,
        responses: {
          "200": {
            description: `The ${compositionName} ${sectionName} section panel.`,
            content: {
              "application/json": { schema: { $ref: `#/components/schemas/${sectionSchemaName}` } }
            }
          },
          "404": { $ref: "./components/responses.yaml#/NotFound" },
          "500": { $ref: "./components/responses.yaml#/InternalError" }
        }
      };
      if (sectionConfig?.sortable) {
        const xSortable = { fields: sectionConfig.sortable.fields };
        if (sectionConfig.sortable.default !== void 0) {
          xSortable.default = sectionConfig.sortable.default;
        }
        if (sectionConfig.sortable.tieBreaker !== void 0) {
          xSortable.tieBreaker = sectionConfig.sortable.tieBreaker;
        }
        getOp["x-sortable"] = xSortable;
      }
      paths[sectionPath] = {
        parameters: parentParams,
        get: getOp
      };
    }
    const schemaEntry = {
      type: "object",
      description: `Generated section panel response for ${compositionName}.`
    };
    return { paths, schemaName: sectionSchemaName, schemaEntry };
  }
  function generateStateEndpoints(composition, endpointPath, paramIndex, sectionsSchemaName = null) {
    const stateNameInfo = deriveStateResourceName(composition.state);
    if (!stateNameInfo) return { pathEntries: {}, schemaEntries: {} };
    const { defsKey, kebabName } = stateNameInfo;
    const parentBase = endpointPath.replace(/\/[^/]+$/, "");
    const stateBasePath = `${parentBase}/${kebabName}`;
    const sectionPath = `${stateBasePath}/{section}`;
    const itemPath = `${stateBasePath}/{section}/{itemId}`;
    const parentParamNames = extractPathParams(parentBase);
    const parentParams = parentParamNames.map((name) => {
      const ref = paramIndex.get(name);
      return ref ? { $ref: ref } : { name, in: "path", required: true, schema: { type: "string" } };
    });
    const sectionParam = {
      name: "section",
      in: "path",
      required: true,
      schema: sectionsSchemaName ? { $ref: `#/components/schemas/${sectionsSchemaName}` } : { type: "string" },
      description: "Section name within the sectionView composition."
    };
    const itemIdParam = {
      name: "itemId",
      in: "path",
      required: true,
      schema: { type: "string", format: "uuid" },
      description: "Item identifier for collection-backed sections."
    };
    const sectionParams = [...parentParams, sectionParam];
    const itemParams = [...parentParams, sectionParam, itemIdParam];
    const writableSchemaName = `${defsKey}Writable`;
    const resourceSchemaName = defsKey;
    const listSchemaName = `${defsKey}ListResponse`;
    const notFound = { $ref: "./components/responses.yaml#/NotFound" };
    const internalErr = { $ref: "./components/responses.yaml#/InternalError" };
    const badRequest = { $ref: "./components/responses.yaml#/BadRequest" };
    const unprocessable = { $ref: "./components/responses.yaml#/UnprocessableEntity" };
    const resourceRef = { $ref: `#/components/schemas/${resourceSchemaName}` };
    const listRef = { $ref: `#/components/schemas/${listSchemaName}` };
    const readBody = (schemaRef) => ({
      content: { "application/json": { schema: schemaRef } }
    });
    const pathEntries = {
      [sectionPath]: {
        parameters: sectionParams,
        get: {
          summary: `List ${defsKey} state records for a section`,
          operationId: `list${defsKey}BySection`,
          parameters: LIST_QUERY_PARAMS,
          responses: {
            "200": { description: `A page of ${defsKey} records.`, ...readBody(listRef) },
            "404": notFound,
            "500": internalErr
          }
        },
        put: {
          summary: `Replace ${defsKey} state for a section`,
          operationId: `replace${defsKey}BySection`,
          requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${writableSchemaName}` } } } },
          responses: {
            "200": { description: `The ${defsKey} record, replaced.`, ...readBody(resourceRef) },
            "400": badRequest,
            "404": notFound,
            "422": unprocessable,
            "500": internalErr
          }
        },
        patch: {
          summary: `Update ${defsKey} state for a section`,
          operationId: `update${defsKey}BySection`,
          requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${writableSchemaName}` } } } },
          responses: {
            "200": { description: `The ${defsKey} record, updated.`, ...readBody(resourceRef) },
            "400": badRequest,
            "404": notFound,
            "422": unprocessable,
            "500": internalErr
          }
        }
      },
      [itemPath]: {
        parameters: itemParams,
        get: {
          summary: `Get ${defsKey} state for a collection item`,
          operationId: `get${defsKey}ByItem`,
          responses: {
            "200": { description: `The ${defsKey} record.`, ...readBody(resourceRef) },
            "404": notFound,
            "500": internalErr
          }
        },
        put: {
          summary: `Replace ${defsKey} state for a collection item`,
          operationId: `replace${defsKey}ByItem`,
          requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${writableSchemaName}` } } } },
          responses: {
            "200": { description: `The ${defsKey} record, replaced.`, ...readBody(resourceRef) },
            "400": badRequest,
            "404": notFound,
            "422": unprocessable,
            "500": internalErr
          }
        },
        patch: {
          summary: `Update ${defsKey} state for a collection item`,
          operationId: `update${defsKey}ByItem`,
          requestBody: { required: true, content: { "application/json": { schema: { $ref: `#/components/schemas/${writableSchemaName}` } } } },
          responses: {
            "200": { description: `The ${defsKey} record, updated.`, ...readBody(resourceRef) },
            "400": badRequest,
            "404": notFound,
            "422": unprocessable,
            "500": internalErr
          }
        }
      }
    };
    const schemaEntries = generateStateSchemas(composition.state, composition.sections);
    return { pathEntries, schemaEntries };
  }
  function generateStateSchemas(stateConfig, sections = {}) {
    const stateNameInfo = deriveStateResourceName(stateConfig);
    if (!stateNameInfo) return {};
    const { defsKey, camelKey } = stateNameInfo;
    const companionEntry = loadCompanionSchemaEntry(stateConfig);
    const writableProperties = companionEntry?.properties ?? {};
    const writableRequired = companionEntry?.required ?? [];
    const writableSchemaName = `${defsKey}Writable`;
    const resourceSchemaName = defsKey;
    const listSchemaName = `${defsKey}ListResponse`;
    const sectionNames = Object.keys(sections ?? {});
    const frameworkProperties = {
      id: { type: "string", format: "uuid", readOnly: true },
      section: { type: "string", readOnly: true, ...sectionNames.length > 0 ? { enum: sectionNames } : {} },
      // The record this is about, for a section of records: of the resource
      // its section shows, so section is its type and each section maps to
      // that resource. A record's progress goes when the record does.
      itemId: {
        type: ["string", "null"],
        format: "uuid",
        readOnly: true,
        "x-relationship": {
          resource: "Polymorphic",
          discriminator: {
            propertyName: "section",
            mapping: Object.fromEntries(Object.entries(sections ?? {}).map(([name, section]) => [name, { resource: section.resource }]))
          },
          onDelete: "cascade"
        }
      },
      createdAt: { type: "string", format: "date-time", readOnly: true },
      updatedAt: { type: "string", format: "date-time", readOnly: true }
    };
    return {
      [writableSchemaName]: {
        type: "object",
        description: `Client-writable fields for the ${camelKey} state resource. Framework fields (id, section, itemId, createdAt, updatedAt) are added automatically.`,
        ...Object.keys(writableProperties).length > 0 ? { properties: writableProperties } : {},
        ...writableRequired.length > 0 ? { required: writableRequired } : {}
      },
      [resourceSchemaName]: {
        type: "object",
        description: `Generated state resource for ${camelKey}.`,
        allOf: [
          { $ref: `#/components/schemas/${writableSchemaName}` },
          {
            type: "object",
            properties: frameworkProperties,
            required: ["id", "section", "createdAt", "updatedAt"]
          }
        ]
      },
      [listSchemaName]: {
        type: "object",
        description: `Paginated list of ${camelKey} state records.`,
        properties: {
          items: { type: "array", items: { $ref: `#/components/schemas/${resourceSchemaName}` } },
          total: { type: "integer" },
          limit: { type: "integer" },
          offset: { type: "integer" },
          hasNext: { type: "boolean" }
        },
        required: ["items", "total", "limit", "offset", "hasNext"]
      }
    };
  }
  function buildPathToSchemaMap(yamlFiles) {
    const map = /* @__PURE__ */ new Map();
    for (const { spec } of yamlFiles) {
      if (!spec?.paths) continue;
      for (const [path, pathItem] of Object.entries(spec.paths)) {
        const getOp = pathItem?.get;
        if (!getOp) continue;
        const schemaRef = getOp.responses?.["200"]?.content?.["application/json"]?.schema?.$ref;
        if (!schemaRef) continue;
        const match = schemaRef.match(/^#\/components\/schemas\/(.+)$/);
        if (!match) continue;
        const schemaName = match[1];
        const schema = spec.components?.schemas?.[schemaName];
        if (!schema) continue;
        map.set(path, {
          schemaName,
          hasAllOf: Array.isArray(schema.allOf)
        });
      }
    }
    return map;
  }
  function indexResourcesByName(yamlFiles) {
    const entries = [];
    for (const { relativePath, spec } of yamlFiles) {
      if (!spec?.paths) continue;
      for (const resource of buildApiModel(spec).resources) {
        for (const each of [resource, ...resource.singletons]) {
          if (each.name) entries.push([extractDomain(spec), each.name, { relativePath, singleton: each.singleton }]);
        }
      }
    }
    return schemaIndexOf(entries);
  }
  function rootKeyOf(composition) {
    const name = composition.resource ?? "";
    return name.charAt(0).toLowerCase() + name.slice(1);
  }
  function recordRef(name, resourceOf, fromPath) {
    const pointer2 = `#/components/schemas/${name}`;
    const declaredIn = resourceOf(name)?.relativePath;
    if (!declaredIn || !fromPath || declaredIn === fromPath) return { $ref: pointer2 };
    const fromDir = fromPath.split("/").slice(0, -1);
    const to = declaredIn.split("/");
    let shared = 0;
    while (shared < fromDir.length && shared < to.length - 1 && fromDir[shared] === to[shared]) shared++;
    const up = fromDir.slice(shared).map(() => "..");
    return { $ref: `${up.length ? `${up.join("/")}/` : "./"}${to.slice(shared).join("/")}${pointer2}` };
  }
  function editableResponseSchema(compositionName, composition, resourceOf, fromPath) {
    const rootKey = rootKeyOf(composition);
    const properties = { [rootKey]: recordRef(composition.resource, resourceOf, fromPath) };
    for (const [key, include] of Object.entries(composition.include ?? {})) {
      const record = recordRef(include.resource, resourceOf, fromPath);
      properties[key] = resourceOf(include.resource)?.singleton ? { description: `The ${include.resource}, or null when there isn't one.`, anyOf: [record, { type: "null" }] } : {
        type: "object",
        description: `The ${include.resource} records, keyed by id.`,
        propertyNames: { format: "uuid" },
        additionalProperties: record
      };
    }
    return {
      type: "object",
      description: `The ${compositionName} composition: the ${composition.resource} under ${rootKey}, and the records it includes, whole. Change it with a JSON Patch to the same path.`,
      required: Object.keys(properties),
      additionalProperties: false,
      properties
    };
  }
  function editableUpdateOperation(compositionName, schemaName) {
    return {
      summary: `Change ${compositionName}`,
      operationId: `update${toPascalCase(compositionName)}`,
      description: "Applies a JSON Patch (RFC 6902) all or nothing. Each change is made through its record's own operation, as the caller, with that operation's permissions, guards and events; if any change is refused, nothing is saved and no events are sent. A change may add a record under an id the caller chooses, and another change in the same patch may name it.",
      parameters: [{ $ref: "./components/parameters.yaml#/IdempotencyKeyParam" }],
      requestBody: {
        required: true,
        content: { "application/json-patch+json": { schema: { $ref: JSON_PATCH_SCHEMA } } }
      },
      responses: {
        "200": {
          description: `${compositionName} after the patch.`,
          headers: { "Idempotent-Replayed": { $ref: "./components/headers.yaml#/IdempotentReplayed" } },
          content: { "application/json": { schema: { $ref: `#/components/schemas/${schemaName}` } } }
        },
        "400": {
          $ref: "./components/responses.yaml#/BadRequest",
          description: "The body is not a JSON Patch: not JSON, an unknown op, or an op missing what it needs."
        },
        "403": {
          $ref: "./components/responses.yaml#/Forbidden",
          description: "A change's own operation doesn't let the caller make it. Nothing was saved."
        },
        "404": { $ref: "./components/responses.yaml#/NotFound" },
        "409": {
          $ref: "./components/responses.yaml#/Conflict",
          description: "The data changed since it was read: a test operation failed, or a record is in a state its change can't start from. Nothing was saved."
        },
        "415": {
          $ref: "./components/responses.yaml#/UnsupportedMediaType",
          description: "The request body is not application/json-patch+json."
        },
        "422": {
          $ref: "./components/responses.yaml#/UnprocessableEntity",
          description: "The patch can't be applied: a path names nothing in the document, a change's own operation refuses it, such as one to a field marked readOnly, or a change moves a record to another root. Nothing was saved."
        },
        "500": { $ref: "./components/responses.yaml#/InternalError" }
      }
    };
  }
  function generateCompositionOverlay(compositionFile, paramIndex, parentSchemaMap = null, resources = schemaIndexOf([])) {
    const { domain, doc, filePath } = compositionFile;
    const apiSpecFile = compositionFile.apiSpecFile ?? `${domain}-openapi.yaml`;
    const pathsUpdate = {};
    const schemasUpdate = {};
    const extraActions = [];
    for (const [compositionName, composition] of Object.entries(doc.compositions || {})) {
      if (!composition.endpoint?.path) continue;
      const endpointPath = composition.endpoint.path;
      const schemaName = `${toPascalCase(compositionName)}Response`;
      const operationId = `get${toPascalCase(compositionName)}`;
      const operation2 = {
        summary: `Get ${compositionName}`,
        operationId,
        responses: {
          "200": {
            description: `The ${compositionName} composition.`,
            content: {
              "application/json": {
                schema: { $ref: `#/components/schemas/${schemaName}` }
              }
            }
          },
          "404": { $ref: "./components/responses.yaml#/NotFound" },
          "500": { $ref: "./components/responses.yaml#/InternalError" }
        }
      };
      pathsUpdate[endpointPath] = buildPathEntry(endpointPath, "get", operation2, paramIndex, { type: "composition", domain, id: compositionName });
      const schemaEntry = {
        type: "object",
        description: `Generated composition response for ${compositionName}.`
      };
      schemasUpdate[schemaName] = schemaEntry;
      if (composition.compositeType === "editable") {
        schemasUpdate[schemaName] = editableResponseSchema(compositionName, composition, (name) => resources.get(domain, name), compositionFile.apiSpecFile ?? null);
        const marker = { type: "composition", domain, id: compositionName };
        pathsUpdate[endpointPath].patch = buildPathEntry(endpointPath, "patch", editableUpdateOperation(compositionName, schemaName), paramIndex, marker).patch;
      }
      let sectionsSchemaName = null;
      if (composition.compositeType === "sectionView") {
        const sections = composition.sections || {};
        const panel = generateSectionViewPanelEndpoints(compositionName, endpointPath, sections, paramIndex);
        pathsUpdate[endpointPath].get.parameters = LIST_QUERY_PARAMS.filter((p) => !p.$ref.endsWith("/SortParam"));
        const viewNames = Object.keys(composition.views || {});
        if (viewNames.length > 0) {
          const viewParam = {
            name: "view",
            in: "query",
            required: false,
            schema: { type: "string", enum: viewNames },
            description: "Named view projection to apply."
          };
          if (!operation2.parameters) operation2.parameters = [];
          operation2.parameters.push(viewParam);
          for (const pathEntry of Object.values(panel.paths)) {
            if (!pathEntry.get.parameters) pathEntry.get.parameters = [];
            pathEntry.get.parameters.push(viewParam);
          }
        }
        Object.assign(pathsUpdate, panel.paths);
        schemasUpdate[panel.schemaName] = panel.schemaEntry;
        const sectionKeys = Object.keys(sections);
        if (sectionKeys.length > 0) {
          const enumName = `${toPascalCase(compositionName)}Sections`;
          sectionsSchemaName = enumName;
          schemasUpdate[enumName] = {
            type: "string",
            description: `Valid section names for the ${compositionName} sectionView.`,
            enum: sectionKeys,
            "x-generated": "section-enum"
          };
        }
      }
      if (composition.state) {
        const { pathEntries, schemaEntries } = generateStateEndpoints(composition, endpointPath, paramIndex, sectionsSchemaName);
        Object.assign(pathsUpdate, pathEntries);
        Object.assign(schemasUpdate, schemaEntries);
      }
      if (composition.endpoint?.parentLink && parentSchemaMap) {
        const parentPath = endpointPath.replace(/\/[^/]+$/, "");
        const parentInfo = parentSchemaMap.get(parentPath);
        if (parentInfo) {
          const linksBlock = {
            type: "object",
            properties: {
              _links: {
                type: "object",
                readOnly: true,
                description: "Generated composition links.",
                properties: {
                  [compositionName]: {
                    type: "object",
                    description: `Link to the ${compositionName} composition.`,
                    properties: {
                      href: { type: "string", format: "uri-reference", readOnly: true }
                    }
                  }
                }
              }
            }
          };
          if (parentInfo.hasAllOf) {
            extraActions.push({
              target: `$.components.schemas.${parentInfo.schemaName}.allOf`,
              description: `Inject _links.${compositionName} into ${parentInfo.schemaName}`,
              update: linksBlock
            });
          } else {
            extraActions.push({
              target: `$.components.schemas.${parentInfo.schemaName}.properties`,
              description: `Inject _links.${compositionName} into ${parentInfo.schemaName}`,
              update: { _links: linksBlock.properties._links }
            });
          }
        }
      }
    }
    if (Object.keys(pathsUpdate).length === 0) return null;
    const actions = [
      {
        target: "$.paths",
        description: `Add generated composition endpoints for ${domain}`,
        update: pathsUpdate
      },
      {
        target: "$.components.schemas",
        description: `Add generated composition response schemas for ${domain}`,
        update: schemasUpdate
      },
      ...extraActions
    ];
    return {
      overlay: "1.0.0",
      info: {
        title: `${domain} Composition Overlay`,
        version: "1.0.0",
        description: `Auto-generated composition endpoints from ${domain}-compositions.yaml`
      },
      extends: apiSpecFile,
      actions
    };
  }
  function generateCompositionOverlays(compositionFiles, yamlFiles) {
    const parentSchemaMap = buildPathToSchemaMap(yamlFiles);
    const resources = indexResourcesByName(yamlFiles);
    const result = [];
    for (const compositionFile of compositionFiles) {
      const target = yamlFiles.filter(({ relativePath }) => relativePath === compositionFile.apiSpecFile);
      const paramIndex = buildParameterIndex(target);
      const overlay = generateCompositionOverlay(compositionFile, paramIndex, parentSchemaMap, resources);
      if (overlay) {
        result.push({ overlay, domain: compositionFile.domain, target: compositionFile.apiSpecFile ?? null });
      }
    }
    return result;
  }

  // packages/blueprint-core/src/generate/refs.js
  function detectComponentPrefix(spec) {
    return findPrefix(spec) ?? "./";
  }
  function findPrefix(node) {
    if (node === null || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = findPrefix(item);
        if (found !== null) return found;
      }
      return null;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") {
        const match = value.match(/^(?!#)(.*?)components\//);
        if (match) return match[1];
      }
      if (value !== null && typeof value === "object") {
        const found = findPrefix(value);
        if (found !== null) return found;
      }
    }
    return null;
  }
  function rewriteComponentRefs(overlay, fromPrefix, toPrefix) {
    if (fromPrefix === toPrefix) return overlay;
    const walk = (node) => {
      if (node === null || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(walk);
      return Object.fromEntries(
        Object.entries(node).map(([key, value]) => {
          if (key === "$ref" && typeof value === "string" && value.startsWith(`${fromPrefix}components/`)) {
            return [key, toPrefix + value.slice(fromPrefix.length)];
          }
          return [key, walk(value)];
        })
      );
    };
    return walk(overlay);
  }

  // packages/blueprint-core/src/steps.js
  function* everyStep(steps) {
    if (!Array.isArray(steps)) return;
    for (const step of steps) {
      if (!step || typeof step !== "object") continue;
      yield step;
      yield* everyStep(step.then);
      yield* everyStep(step.else);
      yield* everyStep(step.do);
      yield* everyStep(step.catch?.do);
      yield* everyStep(step.forEach?.do);
      for (const branch of Object.values(step.when && typeof step.when === "object" ? step.when : {})) {
        yield* everyStep(branch);
      }
    }
  }

  // packages/blueprint-core/src/generate/rpc.js
  function buildOperationId(trigger, objectName) {
    return `${trigger.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())}${objectName}`;
  }
  function buildRequestBody(requestSchema, defs = {}) {
    if (!requestSchema) return null;
    return {
      // Written only when true: false is OpenAPI's default (naming.md, omit_defaults).
      ...requiresSomething(requestSchema, defs) ? { required: true } : {},
      content: {
        "application/json": {
          // Deep-clone so rewriteLocalDefsRefs does not mutate the source
          // state machine object (which would corrupt the built YAML output).
          schema: JSON.parse(JSON.stringify(requestSchema))
        }
      }
    };
  }
  function requiresSomething(schema, defs) {
    const local2 = typeof schema?.$ref === "string" ? /^#\/\$defs\/(.+)$/.exec(schema.$ref) : null;
    if (schema?.$ref) {
      if (!local2 || !defs[local2[1]]) return true;
      return requiresSomething(defs[local2[1]], defs);
    }
    return (schema?.required ?? []).length > 0 || (schema?.minProperties ?? 0) > 0;
  }
  function rewriteLocalDefsRefs(node, collected) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) rewriteLocalDefsRefs(item, collected);
      return;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string" && value.startsWith("#/$defs/")) {
        const name = extractRefName(value);
        collected.add(name);
        node[key] = `#/components/schemas/${name}`;
      } else {
        rewriteLocalDefsRefs(value, collected);
      }
    }
  }
  function hoistDefs(defs, rootNames, domain) {
    const hoisted = {};
    const queue = [...rootNames];
    while (queue.length > 0) {
      const name = queue.shift();
      if (Object.prototype.hasOwnProperty.call(hoisted, name)) continue;
      const original = defs && defs[name];
      if (!original) {
        console.warn(
          `  ${domain}: state-machine action references #/$defs/${name} but no matching entry exists; ref will dangle`
        );
        continue;
      }
      const clone = JSON.parse(JSON.stringify(original));
      const nested = /* @__PURE__ */ new Set();
      rewriteLocalDefsRefs(clone, nested);
      hoisted[name] = clone;
      for (const nestedName of nested) {
        if (!Object.prototype.hasOwnProperty.call(hoisted, nestedName)) {
          queue.push(nestedName);
        }
      }
    }
    return hoisted;
  }
  function callsAnOperation(steps) {
    for (const { call } of everyStep(steps)) {
      if (call && typeof call === "object") return true;
      if (typeof call === "string" && call.startsWith("$")) return true;
    }
    return false;
  }
  var CALL_FAILURE = "This action makes another call. If that call fails, the action answers with its status and error, so a 404 or 422 may be about that call's record, not this one. If the action handles the failure itself, `details[0]` is this record as it is now.";
  function generateOverlay(stateMachine, endpointInfo) {
    const { itemPath, schemaRef, relativePath, spec, tags = [] } = endpointInfo;
    const apiSpecRef = relativePath || stateMachine.apiSpec;
    const paramIndex = spec ? buildParameterIndex([{ relativePath: apiSpecRef, spec }]) : /* @__PURE__ */ new Map();
    const pathsUpdate = {};
    const seenIds = /* @__PURE__ */ new Set();
    for (const machine of stateMachine.machines || []) {
      const objectName = machine.object || stateMachine.object;
      for (const transition of machine.actions || []) {
        if (seenIds.has(transition.id)) continue;
        seenIds.add(transition.id);
        const rpcPath = `${itemPath}/${transition.id}`;
        const operationId = buildOperationId(transition.id, objectName);
        const from = transition.transition?.from;
        const to = transition.transition?.to ?? "(in-place)";
        const fromLabel = Array.isArray(from) ? from.join(" | ") : from ?? "?";
        const calls = callsAnOperation(transition.steps);
        const described = transition.description || `Trigger the ${transition.id} transition (${fromLabel} \u2192 ${to}).`;
        const operation2 = {
          // The action, in words: it's listed with its resource's operations.
          summary: transition.id.charAt(0).toUpperCase() + transition.id.slice(1).replace(/-/g, " "),
          description: calls ? `${described}

${CALL_FAILURE}` : described,
          operationId,
          ...tags.length ? { tags: [...tags] } : {}
        };
        const requestBody = buildRequestBody(transition.schema?.request || null, stateMachine.$defs);
        if (requestBody) {
          operation2.requestBody = requestBody;
        }
        const declared = transition.response?.schema ?? transition.schema?.response;
        const responseSchema = declared ? JSON.parse(JSON.stringify(declared)) : schemaRef ? { $ref: schemaRef } : { type: "object" };
        operation2.responses = {
          "200": {
            description: "Transition applied successfully.",
            content: { "application/json": { schema: responseSchema } }
          },
          "400": { $ref: "./components/responses.yaml#/BadRequest" },
          // A guard can name the roles allowed to take the action.
          "403": { $ref: "./components/responses.yaml#/Forbidden" },
          "404": { $ref: "./components/responses.yaml#/NotFound" },
          "409": {
            description: "The record is in a state this action can't start from, or one of its guards isn't met.",
            content: { "application/problem+json": { schema: { allOf: [{ $ref: "./components/responses.yaml#/Error" }, { properties: { code: { enum: ["CONFLICT"] } } }] } } }
          },
          ...requestBody || calls ? { "422": { $ref: "./components/responses.yaml#/UnprocessableEntity" } } : {},
          "500": { $ref: "./components/responses.yaml#/InternalError" }
        };
        pathsUpdate[rpcPath] = buildPathEntry(rpcPath, "post", operation2, paramIndex, {
          type: "state-machine-action",
          domain: stateMachine.domain,
          // Two machines in a domain can each have an action of the same
          // name, so the action is named with its machine's resource.
          resource: objectName,
          id: transition.id
        });
      }
    }
    const neededDefs = /* @__PURE__ */ new Set();
    rewriteLocalDefsRefs(pathsUpdate, neededDefs);
    const hoistedSchemas = hoistDefs(stateMachine.$defs, neededDefs, stateMachine.domain);
    const actions = [
      {
        target: "$.paths",
        description: `Add state machine transition endpoints for ${stateMachine.domain}`,
        update: pathsUpdate
      }
    ];
    if (Object.keys(hoistedSchemas).length > 0) {
      actions.push({
        target: "$.components.schemas",
        description: `Hoist state-machine action $defs into components.schemas for ${stateMachine.domain}`,
        update: hoistedSchemas
      });
    }
    return {
      overlay: "1.0.0",
      info: {
        title: `${stateMachine.domain} RPC Overlay`,
        version: "1.0.0",
        description: `Auto-generated RPC endpoints from ${stateMachine.domain}-state-machine.yaml`
      },
      extends: apiSpecRef,
      actions
    };
  }
  function generateRpcOverlays(docs) {
    const overlays = [];
    for (const doc of docs) {
      if (doc.type !== "state-machine") continue;
      const stateMachine = doc.content;
      if (!stateMachine?.domain || !Array.isArray(stateMachine.machines)) continue;
      for (const machine of stateMachine.machines) {
        if (!machine?.object) continue;
        const governed2 = governedResource(docs, stateMachine.domain, machine.object);
        if (!governed2) continue;
        const { api, resource } = governed2;
        const itemPath = resource.paths.item;
        const getOperation = api.content.paths?.[itemPath]?.get;
        const overlay = generateOverlay(
          { ...stateMachine, machines: [machine] },
          {
            itemPath,
            schemaRef: getOperation?.responses?.["200"]?.content?.["application/json"]?.schema?.$ref ?? null,
            tags: getOperation?.tags ?? [],
            relativePath: api.relativePath ?? api.path,
            spec: api.content
          }
        );
        overlays.push({
          domain: stateMachine.domain,
          overlay: rewriteComponentRefs(overlay, "./", detectComponentPrefix(api.content)),
          actionCount: (machine.actions ?? []).length
        });
      }
    }
    return overlays;
  }

  // packages/blueprint-core/src/generate/events.js
  var BASE_EVENTS = "https://contracts.codeforamerica.org/core/defs/events.yaml";
  var OPENAPI_SCHEMA_FORMAT = "application/vnd.oai.openapi;version=3.1.0";
  var asOpenApi = (schema) => ({ schemaFormat: OPENAPI_SCHEMA_FORMAT, schema });
  var ENVELOPE = { $ref: `${BASE_EVENTS}#/$defs/Event` };
  var EXAMPLE_EVENT_ID = "00000000-0000-4000-8000-000000000000";
  var EXAMPLE_SUBJECT = "00000000-0000-4000-8000-000000000001";
  var EXAMPLE_TIME = "2024-01-01T00:00:00Z";
  var MANAGED_FIELDS = /* @__PURE__ */ new Set(["id", "createdAt", "updatedAt", "status"]);
  var typeOf = (schema) => Array.isArray(schema?.type) ? schema.type.find((t) => t !== "null") : schema?.type;
  function sampleValue(schema, name, record) {
    if (record && name in record) return record[name];
    if (!schema || typeof schema !== "object" || schema.$ref) return {};
    if ("const" in schema) return schema.const;
    if (schema.example !== void 0) return schema.example;
    if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0];
    if (schema.default !== void 0) return schema.default;
    const values = valueList(schema);
    if (values?.length) return values[0];
    const type = typeOf(schema);
    if (type === "object" || schema.properties) return sampleData(schema, null);
    if (type === "array") return [];
    if (type === "integer" || type === "number") return 0;
    if (type === "boolean") return false;
    if (schema.format === "uuid") return EXAMPLE_SUBJECT;
    if (schema.format === "date-time") return EXAMPLE_TIME;
    if (schema.format === "date") return EXAMPLE_TIME.slice(0, 10);
    return "example";
  }
  function sampleData(schema, record) {
    const properties = schema?.properties ?? {};
    const names = Array.isArray(schema?.required) && schema.required.length ? schema.required : Object.keys(properties);
    return Object.fromEntries(names.map((name) => [name, sampleValue(properties[name], name, record)]));
  }
  function propertiesOf(schema, schemas, seen = /* @__PURE__ */ new Set()) {
    const local2 = typeof schema?.$ref === "string" && schema.$ref.startsWith("#/components/schemas/") ? schemas[schema.$ref.split("/").pop()] : schema;
    if (!local2 || typeof local2 !== "object" || seen.has(local2)) return {};
    seen.add(local2);
    return Object.assign({}, ...(local2.allOf ?? []).map((part) => propertiesOf(part, schemas, seen)), local2.properties ?? {});
  }
  function sampleChange(record, properties) {
    const fields = Object.entries(properties).filter(([name, schema]) => !MANAGED_FIELDS.has(name) && !schema?.readOnly && name in record);
    const listed = fields.find(([name, schema]) => valueList(schema)?.some((v) => v !== record[name]));
    if (listed) {
      const [name, schema] = listed;
      return { field: name, before: record[name], after: valueList(schema).find((v) => v !== record[name]) };
    }
    const text = fields.find(([name]) => typeof record[name] === "string");
    return text ? { field: text[0], before: record[text[0]], after: "example" } : null;
  }
  function exampleEvent({ type, kind, dataSchema, timerId }, { domain, record, properties }) {
    const subject = record?.id ?? EXAMPLE_SUBJECT;
    let data;
    if (kind === "created") data = record ?? {};
    else if (kind === "updated") data = { changes: [record && sampleChange(record, properties)].filter(Boolean) };
    else if (kind === "deleted") data = {};
    else if (kind === "timer") data = { timerId: `${domain}.${timerId}.${subject}` };
    else if (dataSchema && !dataSchema.$ref) data = sampleData(dataSchema, record);
    return {
      specversion: "1.0",
      id: EXAMPLE_EVENT_ID,
      source: `/${domain}`,
      type,
      subject,
      time: EXAMPLE_TIME,
      datacontenttype: "application/json",
      ...data !== void 0 ? { data } : {}
    };
  }
  var pascal = (type) => type.split(/[._-]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  var receiveId = (domain, api, type) => {
    const name = pascal(api ? `${domain}-${api}` : domain);
    return `${name[0].toLowerCase()}${name.slice(1)}Receives${pascal(type)}`;
  };
  function isEventSchema(schema) {
    return typeof schema?.$ref === "string" && schema.$ref.endsWith("/defs/events.yaml#/$defs/Event");
  }
  function eventsOf(api, machines) {
    const domain = api.domain ?? extractDomain(api.content);
    if (!domain) return [];
    const paths = api.content?.paths ?? {};
    const schemas = api.content?.components?.schemas ?? {};
    const fileName = (api.relativePath ?? "").split("/").pop();
    const events = [];
    for (const resource of api.model?.resources ?? []) {
      if (!resource.name || isEventSchema(schemas[resource.name])) continue;
      const named = snakeCase(resource.name).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
      const collection = paths[resource.paths.collection];
      const item = resource.paths.item ? paths[resource.paths.item] : null;
      if (collection?.post) {
        events.push({
          type: eventType(domain, resource.name, "created"),
          summary: `${named} created. Carries the record as created.`,
          data: { $ref: `./${fileName}#/components/schemas/${resource.name}` },
          example: { kind: "created", object: resource.name }
        });
      }
      if (item?.patch) {
        events.push({
          type: eventType(domain, resource.name, "updated"),
          summary: `${named} changed. Carries each changed field, before and after.`,
          data: { $ref: `${BASE_EVENTS}#/$defs/ResourceUpdatedEvent` },
          example: { kind: "updated", object: resource.name }
        });
      }
      if (item?.delete) {
        events.push({
          type: eventType(domain, resource.name, "deleted"),
          summary: `${named} deleted. The subject is its id.`,
          data: { $ref: `${BASE_EVENTS}#/$defs/ResourceDeletedEvent` },
          example: { kind: "deleted", object: resource.name }
        });
      }
    }
    for (const entry of machines) {
      for (const emitted of entry.machine.emits ?? []) {
        events.push({
          type: eventType(entry.domain, entry.object, emitted.id),
          summary: emitted.description ?? `${entry.object} ${emitted.id}.`,
          data: emitted.schema ?? null,
          example: { kind: "emitted", object: entry.object, dataSchema: emitted.schema ?? null }
        });
      }
      for (const timer of entry.machine.timers ?? []) {
        events.push({
          type: eventType(entry.domain, entry.object, timer.id),
          summary: `${timer.description ?? `The ${timer.id} timer fired.`} Published by the timer service when the timer fires; the subject is the record the timer is for.`,
          data: { $ref: `${BASE_EVENTS}#/$defs/TimerCallbackEvent` },
          // The timer service sends it, not this API; the machine receives it.
          timer: true,
          example: { kind: "timer", object: entry.object, timerId: timer.id }
        });
      }
    }
    return events;
  }
  function receivedBy(machines) {
    return [...new Set(machines.flatMap((entry) => (entry.machine.on ?? []).map((reaction) => reaction.type).filter(Boolean)))];
  }
  function channelHomes(positioned, catalogs) {
    const homes = /* @__PURE__ */ new Map();
    const add = (relativePath, channels) => {
      for (const [key, channel] of Object.entries(channels ?? {})) {
        const home = { relativePath, key, messages: Object.keys(channel?.messages ?? {}) };
        for (const type of new Set([key, channel?.address].filter(Boolean))) {
          if (!homes.has(type)) homes.set(type, home);
        }
      }
    };
    for (const catalog of catalogs) add(catalog.relativePath, catalog.content.channels);
    for (const doc of positioned.filter((d) => d.type === "asyncapi")) add(doc.relativePath, doc.content?.channels);
    return homes;
  }
  function operation(action, key, messageNames) {
    const channel = `#/channels/${key}`;
    return {
      action,
      channel: { $ref: channel },
      messages: messageNames.map((name) => ({ $ref: `${channel}/messages/${name}` }))
    };
  }
  function buildEventCatalogs(positioned) {
    const samples = buildExamples(positioned);
    let machines = [];
    try {
      machines = readStateMachines(positioned);
    } catch {
    }
    const byApi = /* @__PURE__ */ new Map();
    for (const api of positioned.filter((d) => d.type === "openapi" && d.relativePath?.endsWith("-openapi.yaml"))) {
      const domain = api.domain ?? extractDomain(api.content);
      if (!domain) continue;
      const declared = extractApi(api.content);
      const key = `${domain}\0${declared ?? ""}`;
      if (!byApi.has(key)) byApi.set(key, { domain, declared, apis: [] });
      byApi.get(key).apis.push(api);
    }
    const catalogs = [];
    for (const { domain, declared, apis } of byApi.values()) {
      apis.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
      const channels = {};
      const messages = {};
      const schemas = {};
      const operations = {};
      const sent = [];
      const received = /* @__PURE__ */ new Set();
      for (const api of apis) {
        const attached = machines.filter((m) => m.apiPath === api.path);
        for (const type of receivedBy(attached)) received.add(type);
        const apiSchemas = api.content?.components?.schemas ?? {};
        for (const { type, summary, data, timer, example } of eventsOf(api, attached)) {
          const name = pascal(type);
          if (messages[name] && messages[name].name !== type) {
            throw new Error(`${api.relativePath}: events "${messages[name].name}" and "${type}" would both be documented as ${name}. Rename one.`);
          }
          const record = samples[domain]?.[example.object]?.[0]?.data ?? null;
          const payload = exampleEvent({ type, ...example }, {
            domain,
            record,
            properties: propertiesOf({ $ref: `#/components/schemas/${example.object}` }, apiSchemas)
          });
          channels[type] = { address: type, messages: { [name]: { $ref: `#/components/messages/${name}` } } };
          messages[name] = {
            name: type,
            summary,
            payload: asOpenApi({ $ref: `#/components/schemas/${name}Event` }),
            examples: [{ name: "Example", summary: "An example of this event.", payload }]
          };
          const properties = { type: { type: "string", const: type } };
          if (data) properties.data = data;
          schemas[`${name}Event`] = asOpenApi({ allOf: [ENVELOPE, { type: "object", required: data ? ["type", "data"] : ["type"], properties }] });
          if (!timer) operations[`send${name}`] = operation("send", type, [name]);
          sent.push(type);
        }
      }
      if (sent.length === 0 && received.size === 0) continue;
      const first = apis[0];
      const dir = first.relativePath.slice(0, first.relativePath.lastIndexOf("/") + 1);
      const named = declared ? `${domain}-${declared}` : domain;
      catalogs.push({
        relativePath: `${dir}${named}-events-asyncapi.yaml`,
        received: [...received],
        events: sent,
        content: {
          asyncapi: "3.0.0",
          info: {
            title: `${named} events`,
            version: first.content?.info?.version ?? "0.0.0",
            "x-domain": domain,
            ...declared ? { "x-api": declared } : {},
            description: `The events ${declared ? `${domain}'s ${declared} API` : `${domain}'s API`} and the state machines attached to its resources send, and the events those machines receive. Generated by build; not edited by hand.`
          },
          channels,
          operations,
          ...Object.keys(messages).length ? { components: { messages, schemas } } : {}
        }
      });
    }
    const homes = channelHomes(positioned, catalogs);
    for (const catalog of catalogs) {
      const { channels, operations } = catalog.content;
      for (const type of catalog.received) {
        const home = homes.get(type);
        if (!home) continue;
        const local2 = home.relativePath === catalog.relativePath;
        const key = local2 ? home.key : type;
        if (!local2) {
          channels[key] = { $ref: `${relativeFile(catalog.relativePath, home.relativePath)}#/channels/${home.key}` };
        }
        operations[receiveId(catalog.content.info["x-domain"], catalog.content.info["x-api"], type)] = operation("receive", key, home.messages);
      }
      delete catalog.received;
      if (Object.keys(operations).length === 0) delete catalog.content.operations;
    }
    return catalogs;
  }

  // packages/blueprint-core/src/generate.js
  function generatedOverlays(docs) {
    return buildOverlays(positionedOnly(docs));
  }
  function rulesApis(docs) {
    return buildRulesApis(positionedOnly(docs));
  }
  function eventsAsyncapis(docs) {
    return buildEventCatalogs(positionedOnly(docs)).map(({ relativePath, content }) => toDoc({ path: relativePath, relativePath, type: "asyncapi", content }));
  }
  function positionedOnly(docs) {
    const positioned = docs.filter((doc) => doc.relativePath !== null);
    assertPositioned(docs, positioned);
    return positioned;
  }
  function buildOverlays(positioned) {
    const inputFiles = specsOf(positioned);
    const rpc = generateRpcOverlays(positioned).map((entry) => entry.overlay);
    const overlays = [
      ...rpc,
      ...alignRefs(compositionOverlays(positioned, inputFiles), positioned)
    ];
    refuseHandWritten(overlays, positioned);
    return overlays;
  }
  function buildRulesApis(positioned) {
    const { apis } = rulesArtifacts(positioned);
    return [...apis].map(([relativePath, content]) => toDoc({ path: relativePath, relativePath, type: "openapi", content }));
  }
  function specsOf(positioned) {
    return positioned.map((doc) => ({ relativePath: doc.relativePath, spec: doc.content }));
  }
  function refuseHandWritten(overlays, docs) {
    const byPath = new Map(docs.map((doc) => [doc.relativePath, doc]));
    const conflicts = [];
    for (const overlay of overlays) {
      const target = byPath.get(overlay.extends);
      if (!target) continue;
      for (const action of overlay.actions ?? []) {
        if (action.target !== "$.paths" || !action.update) continue;
        for (const [path, generated] of Object.entries(action.update)) {
          for (const [method, operation2] of Object.entries(generated ?? {})) {
            const written = target.content?.paths?.[path]?.[method];
            const source = operation2?.["x-relationship"];
            if (!written || !source?.type || written["x-relationship"]?.type === source.type) continue;
            conflicts.push(`${method.toUpperCase()} ${path} is written in ${target.relativePath} and also generated from ${describeSource(source)}.`);
          }
        }
      }
    }
    if (conflicts.length > 0) {
      throw new Error(
        `${conflicts.join("\n")}
An endpoint generated from another contract comes from that contract; remove it from the OpenAPI document.`
      );
    }
  }
  function describeSource({ type, domain, id }) {
    if (type === "state-machine-action") return `the ${domain} state machine's "${id}" action`;
    if (type === "composition") return `the ${domain} composition "${id}"`;
    return `${type} "${id}"`;
  }
  function alignRefs(generated, docs) {
    return generated.map(({ overlay, target: targetPath }) => {
      const target = targetPath ? docs.find((doc) => doc.relativePath === targetPath) : null;
      if (!target) return overlay;
      if (typeof overlay.extends === "string" && fileNameOf(overlay.extends) === fileNameOf(target.relativePath)) {
        overlay.extends = target.relativePath;
      }
      return rewriteComponentRefs(overlay, "./", detectComponentPrefix(target.content));
    });
  }
  function hostPath(docs, doc) {
    const collections = Object.values(doc.content.compositions ?? {}).map((c) => c?.resource).filter(Boolean);
    const declared = declaredResource(docs, doc.content.domain, collections, doc.relativePath ?? doc.path);
    return declared ? declared.api.relativePath ?? null : null;
  }
  function assertPositioned(docs, positioned) {
    if (positioned.length === docs.length) return;
    const orphans = docs.filter((doc) => doc.relativePath === null).filter((doc) => doc.type === "compositions" || doc.type === "rules").map((doc) => doc.path);
    if (orphans.length > 0) {
      throw new Error(
        "generate() needs each document's position within the contract set to address overlay targets, but these were loaded without one:\n  " + orphans.join("\n  ") + "\nLoad them via discover(), which supplies relativePath."
      );
    }
  }
  function compositionOverlays(docs, inputFiles) {
    const compositionFiles = docs.filter((doc) => doc.type === "compositions" && doc.content?.compositions).map((doc) => ({
      filePath: doc.path,
      domain: doc.content.domain,
      doc: doc.content,
      apiSpecFile: hostPath(docs, doc)
    }));
    return compositionFiles.length > 0 ? generateCompositionOverlays(compositionFiles, inputFiles) : [];
  }
  function rulesArtifacts(docs) {
    const rulesFiles = docs.filter((doc) => doc.type === "rules" && doc.content?.rulesets).map((doc) => ({ relativePath: doc.relativePath, doc: doc.content }));
    if (rulesFiles.length === 0) return { graphs: /* @__PURE__ */ new Map(), apis: /* @__PURE__ */ new Map() };
    const byRelativePath = new Map(docs.map((d) => [d.relativePath, d]));
    const resolve = (ref, rulesDoc) => {
      if (typeof ref !== "string") return null;
      if (ref.startsWith("#")) {
        let node = rulesDoc;
        for (const segment of ref.slice(1).split("/").filter(Boolean)) {
          if (node === null || typeof node !== "object") return null;
          node = node[segment];
        }
        return node ?? null;
      }
      const owner = docs.find((d) => d.content === rulesDoc);
      const found = followRef(ref, byPath, owner?.relativePath);
      return found ? rebaseRefs(found.node, found.relativePath) : null;
    };
    const byPath = indexByRelativePath(docs);
    return generateRulesResults(rulesFiles, resolve);
  }
  function rebaseRefs(node, fromPath) {
    if (Array.isArray(node)) return node.map((item) => rebaseRefs(item, fromPath));
    if (!node || typeof node !== "object") return node;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string" && !/^https?:/.test(value)) {
        const { file, pointer: pointer2 } = splitRef(value);
        out[key] = `${file ? normalizeRefPath(file, fromPath) : fromPath}#${pointer2 ?? ""}`;
      } else {
        out[key] = rebaseRefs(value, fromPath);
      }
    }
    return out;
  }

  // packages/blueprint-core/src/operations.js
  var METHODS = ["get", "put", "post", "patch", "delete"];
  function readOperations(docs) {
    const positioned = docs.filter((d) => d.relativePath !== null);
    let overlays;
    let generatedDocs;
    try {
      overlays = generatedOverlays(positioned);
      generatedDocs = [...rulesApis(positioned), ...eventsAsyncapis(positioned)];
    } catch {
      return null;
    }
    const have = new Set(positioned.map((d) => d.relativePath));
    const sources = [...positioned, ...generatedDocs.filter((d) => !have.has(d.relativePath))];
    const domainOfFile = new Map(sources.map((d) => [d.relativePath, d.domain ?? extractDomain(d.content)]));
    const apiOfFile = new Map(sources.map((d) => [d.relativePath, extractApi(d.content)]));
    const domainOf = (file) => domainOfFile.get(file) ?? null;
    const apiOf = (file) => apiOfFile.get(file) ?? null;
    const all = [];
    const repeated = [];
    const inFile = /* @__PURE__ */ new Map();
    const add = (operation2) => {
      const key = `${operation2.file}#${operation2.id}`;
      const earlier = inFile.get(key);
      if (earlier) {
        if (earlier.method !== operation2.method || earlier.path !== operation2.path) repeated.push(operation2);
        return;
      }
      inFile.set(key, operation2);
      all.push(operation2);
    };
    const fromPaths = (paths, file) => {
      for (const [path, item] of Object.entries(paths ?? {})) {
        for (const method of METHODS) {
          const id = item?.[method]?.operationId;
          if (id) add({ id, domain: domainOf(file), api: apiOf(file), file, kind: "openapi", method: method.toUpperCase(), path });
        }
      }
    };
    for (const doc of sources) {
      if (doc.type === "openapi") fromPaths(doc.content?.paths, doc.relativePath);
      if (doc.type === "asyncapi") {
        for (const [id, operation2] of Object.entries(doc.content?.operations ?? {})) {
          const key = /^#\/channels\/([^/]+)$/.exec(operation2?.channel?.$ref ?? "")?.[1];
          const channel = key ? doc.content?.channels?.[key] : null;
          const event = channel?.address ?? key ?? null;
          add({ id, domain: domainOf(doc.relativePath), api: apiOf(doc.relativePath), file: doc.relativePath, kind: "asyncapi", action: operation2?.action, event });
        }
      }
    }
    for (const overlay of overlays) {
      if (!overlay.extends) continue;
      for (const action of overlay.actions ?? []) {
        if (action.target === "$.paths") fromPaths(action.update, overlay.extends);
      }
    }
    const byId = {};
    for (const operation2 of all) (byId[operation2.id] ??= []).push(operation2);
    return { all, repeated, byId };
  }

  // packages/blueprint-core/src/references.js
  function readReferences(docs) {
    const byRelativePath = indexByRelativePath(docs);
    const pathByRelativePath = new Map(docs.filter((d) => d.relativePath).map((d) => [d.relativePath, d.path]));
    const byUrl = new Map([
      ...docs.filter((d) => typeof d.content?.$id === "string").map((d) => [d.content.$id, d]),
      ...docs.filter((d) => d.url).map((d) => [d.url, d])
    ]);
    const references = [];
    for (const doc of docs) {
      for (const { ref, external } of doc.refs ?? []) {
        if (!external) continue;
        const { file, pointer: pointer2 } = splitRef(ref);
        const addressed = byUrl.get(file);
        if (addressed) {
          const target = pointerInto(addressed.content, pointer2);
          references.push({ from: doc.path, ref, document: addressed.path, resolved: target !== void 0, target: target ?? null });
          continue;
        }
        const found = followRef(ref, byRelativePath, doc.relativePath);
        references.push({
          from: doc.path,
          ref,
          document: found ? pathByRelativePath.get(found.relativePath) ?? null : null,
          resolved: Boolean(found),
          target: found?.node ?? null
        });
      }
    }
    return references;
  }

  // packages/blueprint-core/src/extract.js
  var READERS = {
    relationships: buildRelationshipIndex,
    "state-machines": readStateMachines,
    compositions: readCompositions,
    rules: readRules,
    "sla-types": readSlaTypes,
    metrics: readMetrics,
    config: readConfigs,
    registries: readRegistries,
    examples: buildExamples,
    docs: docsFromArtifact,
    operations: readOperations,
    references: readReferences
  };
  function extract(docs, type, options) {
    const reader = READERS[type];
    if (!reader) {
      throw new Error(
        `extract: unknown type "${type}". Known types: ${Object.keys(READERS).join(", ")}.`
      );
    }
    return reader(docs, options);
  }

  // packages/transcription/demos/as-microphone.js
  function answerMicrophone(picked) {
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) return;
    const browsers = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      if (!constraints?.audio || constraints.video) return browsers(constraints);
      const given = picked();
      if (!given) throw new DOMException("No audio was given", "NotAllowedError");
      if (given.microphone) return browsers(constraints);
      if (given.call) return onACall(await browsers(constraints), devices);
      return playing(given.recording);
    };
  }
  async function onACall(microphone, devices) {
    const shared = await devices.getDisplayMedia({ video: true, audio: true });
    if (!shared.getAudioTracks().length) {
      for (const track of [...shared.getTracks(), ...microphone.getTracks()]) track.stop();
      throw new DOMException("The call's tab was shared without its sound", "NotAllowedError");
    }
    const mixing = new AudioContext();
    const merged = mixing.createChannelMerger(2);
    mixing.createMediaStreamSource(microphone).connect(merged, 0, 0);
    mixing.createMediaStreamSource(new MediaStream(shared.getAudioTracks())).connect(merged, 0, 1);
    const given = mixing.createMediaStreamDestination();
    given.channelCount = 2;
    merged.connect(given);
    for (const track of given.stream.getTracks()) {
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        for (const each of [...shared.getTracks(), ...microphone.getTracks()]) each.stop();
        mixing.close().catch(() => {
        });
      };
    }
    return given.stream;
  }
  async function playing(recording) {
    const speakers = new AudioContext();
    const source = speakers.createBufferSource();
    source.buffer = await speakers.decodeAudioData(await recording.arrayBuffer());
    const given = speakers.createMediaStreamDestination();
    given.channelCount = Math.min(2, source.buffer.numberOfChannels);
    source.connect(speakers.destination);
    source.connect(given);
    for (const track of given.stream.getTracks()) {
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        source.onended = null;
        speakers.close().catch(() => {
        });
      };
    }
    source.onended = () => speakers.close().catch(() => {
    });
    source.start();
    return given.stream;
  }

  // packages/transcription/demos/from-contracts.js
  var OPERATIONS = [
    "createSession",
    "getSession",
    "startSession",
    "pauseSession",
    "resumeSession",
    "stopSession",
    "createTranscript",
    "getTranscript",
    "listTranscriptEntries",
    "addTranscriptEntry",
    "pauseTranscript",
    "resumeTranscript",
    "closeTranscript",
    "getTranscriptionProfile",
    "updateTranscriptionProfile",
    "listEvents"
  ];
  var CREATES = ["createSession", "createTranscript"];
  function machineOf(docs, object) {
    for (const doc of docs.filter((d) => d.type === "state-machine")) {
      const machine = (doc.content?.machines ?? []).find((m) => m?.object === object);
      if (machine) return machine;
    }
    return null;
  }
  function stateDescriptions(docs, object) {
    const states = machineOf(docs, object)?.states ?? [];
    return Object.fromEntries(states.filter((s) => s?.id && s.description).map((s) => [s.id, s.description]));
  }
  var local = (doc, node) => typeof node?.$ref === "string" && node.$ref.startsWith("#/") ? node.$ref.slice(2).split("/").reduce((at, key) => at?.[key], doc.content) : node;
  function propertyExample(doc, schema, name, seen = /* @__PURE__ */ new Set()) {
    const node = local(doc, schema);
    if (!node || typeof node !== "object" || seen.has(node)) return void 0;
    seen.add(node);
    const own = local(doc, node.properties?.[name])?.example;
    if (own !== void 0) return own;
    for (const part of node.allOf ?? []) {
      const found = propertyExample(doc, part, name, seen);
      if (found !== void 0) return found;
    }
    return void 0;
  }
  function startingBody(doc, operation2) {
    const json = operation2.requestBody?.content?.["application/json"];
    const example = json?.example ?? local(doc, Object.values(json?.examples ?? {})[0])?.value ?? {};
    const model = example.model ?? propertyExample(doc, json?.schema, "model");
    return { ...example, ...model !== void 0 ? { model } : {} };
  }
  function conversationOperations(docs) {
    const found = {};
    for (const doc of docs.filter((d) => d.type === "openapi")) {
      for (const [path, item] of Object.entries(doc.content?.paths ?? {})) {
        for (const method of ["get", "post", "put", "patch", "delete"]) {
          const operation2 = item?.[method];
          const id = operation2?.operationId;
          if (!OPERATIONS.includes(id)) continue;
          found[id] = { method: method.toUpperCase(), path, domain: doc.domain ?? null };
          if (CREATES.includes(id)) found[id].start = startingBody(doc, operation2);
        }
      }
    }
    const missing = OPERATIONS.filter((id) => !found[id]);
    if (missing.length) throw new Error(`The contracts have no ${missing.join(", ")}, which the conversation calls.`);
    return found;
  }
  function speakersOf(docs) {
    for (const doc of docs.filter((d) => d.type === "openapi")) {
      const values = doc.model?.schemas?.["#/components/schemas/Speaker"]?.values;
      if (values) return values.map(({ value }) => value);
    }
    return [];
  }
  var labelOf = (docs, section, key) => docs.filter((doc) => doc.type === "annotations").map((doc) => doc.content?.[section]?.[key]?.label).find(Boolean);
  function transcriptionServices(docs) {
    return docs.filter((doc) => doc.type === "registry" && doc.content?.type === "transcription-services").flatMap((registry) => Object.entries(registry.content?.entries ?? {})).map(([name]) => ({ name, label: labelOf(docs, "registry", `transcription-services.${name}`) }));
  }
  var profilesIn = (docs) => docs.find((doc) => Array.isArray(doc.content?.profiles?.entries))?.content.profiles.entries ?? [];
  function profileChoices(docs) {
    const entries = profilesIn(docs);
    return {
      providers: [...new Set(entries.map((entry) => entry.provider).filter((provider) => provider && provider !== "none"))],
      languages: [...new Set(entries.flatMap((entry) => entry.languages ?? []))]
    };
  }
  function defaultProfiles(docs) {
    const entries = profilesIn(docs);
    return {
      spoken: entries.find((entry) => entry.provider && entry.provider !== "none")?.id ?? null,
      typed: entries.find((entry) => entry.provider === "none")?.id ?? null
    };
  }
  function conversationLabels(docs) {
    const actions = (object) => Object.fromEntries((machineOf(docs, object)?.actions ?? []).map(({ id }) => [id, labelOf(docs, "operations", `${object.toLowerCase()}.${id}`)]).filter(([, said]) => said));
    return {
      session: actions("Session"),
      transcript: actions("Transcript"),
      speakers: Object.fromEntries(speakersOf(docs).map((value) => [value, labelOf(docs, "schema", `transcriptEntry.speaker.${value}`)]).filter(([, said]) => said))
    };
  }
  function fromContracts(docs) {
    return {
      operations: conversationOperations(docs),
      speakers: speakersOf(docs),
      states: { session: stateDescriptions(docs, "Session"), transcript: stateDescriptions(docs, "Transcript") },
      services: transcriptionServices(docs),
      choices: profileChoices(docs),
      profiles: defaultProfiles(docs),
      labels: conversationLabels(docs)
    };
  }

  // packages/transcription/demos/conversation.js
  var CALLER = "transcription-demo";
  var CLIENT = "transcription-demo/1.0.0";
  var EVENT = "transcription.session.";
  var LIMITS = [["PT30S", "30 seconds"], ["PT1M", "1 minute"], ["PT5M", "5 minutes"], ["PT30M", "30 minutes"]];
  var stateName = (id) => {
    const words = String(id).replace(/[_-]+/g, " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  var NOTICES = {
    spoken: [
      {
        what: "Lines arrive a moment after they're said",
        when: "Every time: the audio goes to the service, which sends text back. A line appears once the service has received enough audio.",
        how: "Play the recording, or speak, and notice the pause before each line appears."
      },
      {
        what: "A line can change while it's still being transcribed",
        when: "While someone is talking, the newest line is gray: the service is still working out what was said, and its words can change until the line is finished.",
        how: "Watch the gray line while someone is still talking."
      },
      {
        what: "Off the record, nothing is sent or saved",
        when: "From Pause until Resume. The connection to the service is closed, so no audio leaves the browser, and the transcript marks the stretch.",
        how: "Pause mid-sentence, wait, then Resume."
      },
      {
        what: "A quiet conversation closes itself",
        when: "When nothing is said for the time in Closes after, the transcript closes, and the session with it.",
        how: "Set Closes after to 30 seconds, start, and say nothing."
      }
    ],
    typed: [
      {
        what: "A typed message is saved as sent, with who sent it",
        when: "At once, as it's sent. There's no service working out the words or the speaker.",
        how: "Send a message from each side and compare it with a spoken line."
      },
      {
        what: "Off the record, nothing is saved",
        when: "From Pause until Resume. A message sent in between is refused, and the transcript marks the stretch.",
        how: "Pause, send a message, then Resume."
      },
      {
        what: "A quiet conversation closes itself",
        when: "When nothing is sent for the time in Closes after, the transcript closes.",
        how: "Set Closes after to 30 seconds, start, and send nothing."
      }
    ]
  };
  function transcriptRows(entries, inProgress = null) {
    const rows = [...entries].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).map((entry) => {
      if (entry.kind === "pause") return { kind: "pause", time: entry.startedAt, text: "Off the record: nothing was heard or kept" };
      if (entry.kind === "gap") return { kind: "gap", time: entry.startedAt, text: "Not captured: the connection wasn't open" };
      return { kind: "line", time: entry.startedAt, speaker: entry.speaker, text: entry.text ?? "" };
    });
    if (inProgress?.text) rows.push({ kind: "heard", speaker: inProgress.speaker, text: inProgress.text });
    return rows;
  }
  function lineInProgress(events) {
    const finished = new Set(events.filter((e) => e.type === `${EVENT}line_finished`).map((e) => e.data?.key));
    const updates = events.filter((e) => e.type === `${EVENT}line_updated` && !finished.has(e.data?.key)).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const latest = updates.at(-1);
    return latest ? { text: latest.data?.text ?? "", speaker: latest.data?.speaker } : null;
  }
  var STYLE = `
  .pg-demo { --ink: #1a1a1a; --muted: #555; --line: #e2e2e2; --card: #fff;
    --accent: var(--color-primary, #2b6cb0); --soft: var(--color-secondary-lighter, #eef4fb); color: var(--ink); }
  .pg-demo { display: grid; grid-template-columns: minmax(0, 1fr) 18rem; gap: 1.5rem; align-items: start; }
  @media (max-width: 800px) { .pg-demo { grid-template-columns: 1fr; } }
  .pg-conversation { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 1rem; }
  .pg-modes { display: flex; gap: 0; margin-bottom: .75rem; }
  .pg-modes button { font: inherit; font-weight: 600; font-size: 13px; padding: 4px 14px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; }
  .pg-modes button:first-child { border-radius: 4px 0 0 4px; }
  .pg-modes button:last-child { border-radius: 0 4px 4px 0; border-left: 0; }
  .pg-modes button[aria-pressed="true"] { background: var(--accent); color: #fff; }
  .pg-setup fieldset { border: 0; padding: 0; margin: 0 0 .75rem; display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; }
  .pg-setup legend { font-weight: 600; float: left; margin-right: .5rem; }
  .pg-audio { display: grid; grid-template-columns: max-content max-content 1fr; gap: .35rem .75rem; align-items: center; margin-bottom: .75rem; }
  .pg-audio-legend { font-weight: 600; }
  .pg-uses { color: var(--muted); font-size: 14px; display: inline-flex; align-items: center; gap: .35rem; flex-wrap: wrap; }
  .pg-uses .pg-switch { font: inherit; padding: 0; border: 0; background: none; color: var(--accent); text-decoration: underline; cursor: pointer; }
  .pg-option { display: inline-flex; align-items: center; gap: .35rem; white-space: nowrap; }
  .pg-choose { font: inherit; font-weight: 600; font-size: 12px; padding: 2px 10px; border-radius: 4px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; margin-left: .25rem; }
  .pg-chosen { font-size: 13px; color: var(--muted); max-width: 14rem; overflow: hidden; text-overflow: ellipsis; }
  .pg-controls { display: flex; gap: .5rem; flex-wrap: wrap; }
  .pg-controls button { font: inherit; font-weight: 600; font-size: 14px; padding: 6px 16px; border-radius: 4px; border: 1px solid var(--accent); background: var(--accent); color: #fff; cursor: pointer; }
  .pg-controls button + button { background: #fff; color: var(--accent); }
  .pg-controls button:disabled { opacity: .5; cursor: default; }
  .pg-status { color: var(--muted); margin: .5rem 0; min-height: 1.5em; }
  .pg-transcript { list-style: none; margin: 0; padding: .5rem; min-height: 12rem; max-height: 28rem; overflow: auto; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
  .pg-row { display: flex; gap: .5rem; padding: 3px 0; align-items: baseline; flex-wrap: wrap; }
  .pg-row time { color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .pg-who { font-weight: 600; font-size: 13px; min-width: 3.5rem; }
  .pg-heard .pg-text { color: #999; }
  .pg-note { color: #999; font-size: 12px; }
  .pg-pause, .pg-gap { color: var(--muted); font-style: italic; border-top: 1px dashed var(--line); border-bottom: 1px dashed var(--line); margin: 2px 0; }
  .pg-compose { display: grid; gap: .4rem; margin-top: .75rem; }
  .pg-message { display: flex; gap: .5rem; align-items: center; }
  .pg-message input { flex: 1; font: inherit; padding: 4px 8px; border: 1px solid #c7c4ea; border-radius: 4px; }
  .pg-message button { font: inherit; font-weight: 600; font-size: 13px; padding: 4px 12px; border-radius: 4px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; }
  .pg-profile { margin-bottom: .75rem; }
  .pg-profile-box { border: 1px solid var(--line); border-radius: 6px; padding: .5rem .75rem; background: var(--soft); font-size: 14px; }
  .pg-profile-head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  .pg-profile-rows { display: grid; grid-template-columns: max-content 1fr; gap: .3rem .75rem; align-items: center; margin-top: .4rem; }
  .pg-profile-label { color: var(--muted); }
  .pg-profile-rows select { font: inherit; }
  .pg-profile-note { margin: .4rem 0 0; font-size: 13px; color: #8a6d3b; }
  .pg-refused { color: #b02b2b; font-size: 13px; margin: 0; min-height: 1.2em; }
  .pg-notices { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: .75rem 1rem; }
  .pg-notices h2 { font-size: 1rem; margin: 0 0 .5rem; color: var(--accent); }
  .pg-notice { border-top: 1px solid var(--line); padding: .4rem 0; }
  .pg-notice summary { cursor: pointer; font-weight: 600; }
  .pg-notice p { margin: .4rem 0 0; font-size: 14px; color: var(--muted); }
  .pg-scenarios { font-size: 13px; margin: .75rem 0 0; }
`;
  var el = (tag, text = "", className = "") => {
    const node = document.createElement(tag);
    if (text !== "") node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function mountConversation(root, { fetch, apis, contracts, settings = {} }) {
    root.classList.add("pg-demo");
    const { operations, speakers, states, services, choices, profiles, labels } = fromContracts(extract(contracts, "docs"));
    const spoken = settings.playground?.spoken ?? profiles.spoken;
    const typed = settings.playground?.typed ?? profiles.typed;
    const sample = settings.playground?.sample ?? null;
    const urlOf = (operationId, ...values) => {
      let i = 0;
      const { domain, path } = operations[operationId];
      return `${apis[domain] ?? ""}${path.replace(/\{[^}]+\}/g, () => encodeURIComponent(values[i++]))}`;
    };
    const modes = [spoken && "spoken", typed && "typed"].filter(Boolean);
    let mode = modes[0];
    let audio = sample ? "recording" : "microphone";
    let ownFile = !sample;
    let file = null;
    let sampled = null;
    let session = null;
    let transcriptId = null;
    let polling = null;
    const leaving = (event) => {
      if (polling) event.preventDefault();
    };
    addEventListener("beforeunload", leaving);
    answerMicrophone(() => audio === "microphone" ? { microphone: true } : audio === "call" ? { call: true } : !ownFile ? sampled ? { recording: sampled } : null : file ? { recording: file } : null);
    const loadSample = async () => {
      if (!sampled) sampled = await (await fetch(sample)).blob();
    };
    const send = async (method, url, body, headers = {}) => {
      const response = await fetch(new Request(url, {
        method,
        headers: { "X-Caller-Id": CALLER, ...body ? { "Content-Type": "application/json" } : {}, ...headers },
        body: body ? JSON.stringify(body) : void 0
      }));
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
      }
      return { status: response.status, ok: response.ok, body: json };
    };
    const tabs = el("div", "", "pg-modes");
    const setup = el("div", "", "pg-setup");
    const controls = el("div", "", "pg-controls");
    const status = el("p", "", "pg-status");
    const profile = el("div", "", "pg-profile");
    const transcript = el("ol", "", "pg-transcript");
    const compose = el("div", "", "pg-compose");
    const notices = el("aside", "", "pg-notices");
    const conversation = el("div", "", "pg-conversation");
    conversation.append(tabs, profile, setup, controls, status, transcript, compose);
    root.append(Object.assign(el("style"), { textContent: STYLE }), conversation, notices);
    const actionLabel = (id) => (mode === "spoken" ? labels.session : labels.transcript)[id] ?? stateName(id);
    const speakerLabel = (value) => labels.speakers?.[value] ?? stateName(value);
    const start = Object.assign(el("button"), { type: "button" });
    const record = Object.assign(el("button"), { type: "button" });
    const stop = Object.assign(el("button"), { type: "button" });
    controls.append(start, record, stop);
    let offTheRecord = false;
    const providers = {};
    const bodyFor = (operationId, profileId, startedAt) => {
      const { model, ...rest } = operations[operationId].start ?? {};
      delete rest.transcriptId;
      const withModel = model !== void 0 && providers[mode] !== "none";
      return { ...rest, ...withModel ? { model } : {}, profileId, client: CLIENT, startedAt };
    };
    const say = (text, name = null) => {
      status.replaceChildren();
      if (name) status.append(el("strong", `${name}: `));
      status.append(text);
    };
    const showControls = (running) => {
      start.hidden = running;
      record.hidden = !running;
      stop.hidden = !running;
      for (const tab of tabs.querySelectorAll("button")) tab.disabled = running;
      for (const input of setup.querySelectorAll("input, button")) input.disabled = running;
      for (const input of profile.querySelectorAll("select")) input.disabled = running;
      for (const input of compose.querySelectorAll("input, button")) input.disabled = !running;
      start.textContent = actionLabel("start");
      record.textContent = actionLabel(offTheRecord ? "resume" : "pause");
      stop.textContent = actionLabel(mode === "spoken" ? "stop" : "close");
    };
    const drawTabs = () => {
      tabs.replaceChildren();
      if (modes.length < 2) return;
      for (const each of modes) {
        const tab = Object.assign(el("button", each === "spoken" ? "Spoken" : "Typed"), { type: "button" });
        tab.setAttribute("aria-pressed", String(each === mode));
        tab.onclick = () => {
          if (each === mode) return;
          mode = each;
          session = null;
          transcriptId = null;
          transcript.replaceChildren();
          draw();
        };
        tabs.append(tab);
      }
    };
    const serviceName = (name) => services.find((service) => service.name === name)?.label ?? stateName(name);
    const drawProfile = async () => {
      const id = mode === "spoken" ? spoken : typed;
      profile.replaceChildren();
      const found = await send("GET", urlOf("getTranscriptionProfile", id));
      if (!found.ok) return;
      const { provider, languages = [], idleTimeout } = found.body;
      providers[mode] = provider;
      const change = async (patch) => {
        const changed = await send("PATCH", urlOf("updateTranscriptionProfile", id), patch);
        if (!changed.ok) say(`Couldn't change the profile: ${changed.body?.detail ?? changed.status}`);
        drawProfile();
      };
      const choose = (label, options, current, onPick) => {
        const pick = el("select");
        pick.setAttribute("aria-label", label);
        const known = options.some(([value]) => value === current);
        for (const [value, text] of known ? options : [...options, [current, current]]) {
          pick.append(Object.assign(el("option", text), { value, selected: value === current }));
        }
        pick.onchange = () => onPick(pick.value);
        return pick;
      };
      const box = el("div", "", "pg-profile-box");
      const head = el("div", "", "pg-profile-head");
      head.append(el("strong", "Profile"));
      const rows = el("div", "", "pg-profile-rows");
      const row = (label, ...value) => {
        const cell = el("span");
        cell.append(...value);
        rows.append(el("span", label, "pg-profile-label"), cell);
      };
      if (mode === "spoken") {
        const offered = [.../* @__PURE__ */ new Set([...choices.providers, provider])].map((each) => [each, serviceName(each)]);
        row("Service", choose("Transcription service", offered, provider, (value) => change({ provider: value })));
        const spoken2 = [...new Set([...choices.languages, languages[0]].filter(Boolean))].map((tag) => [tag, languageName(tag)]);
        row("Language", choose("Language", spoken2, languages[0] ?? "", (value) => change({ languages: [value] })));
      } else {
        row("Service", "None: each message is kept as typed");
      }
      row("Closes after", choose("Closes after", LIMITS, idleTimeout, (value) => change({ idleTimeout: value })), " with nothing said");
      box.append(head, rows);
      profile.append(box);
    };
    const languageName = (tag) => {
      try {
        return new Intl.DisplayNames(["en"], { type: "language" }).of(tag) ?? tag;
      } catch {
        return tag;
      }
    };
    const drawSetup = () => {
      setup.replaceChildren();
      if (mode !== "spoken") return;
      const grid = el("div", "", "pg-audio");
      grid.setAttribute("role", "radiogroup");
      grid.setAttribute("aria-label", "Audio");
      const picker = Object.assign(el("input"), { type: "file", accept: "audio/*", hidden: true });
      picker.onchange = () => {
        file = picker.files?.[0] ?? null;
        if (file) {
          ownFile = true;
          audio = "recording";
        }
        drawSetup();
      };
      const link = (text, onclick) => Object.assign(el("button", text, "pg-switch"), { type: "button", onclick });
      const choose = (text) => Object.assign(el("button", text, "pg-choose"), { type: "button", onclick: () => picker.click() });
      const recording = el("span", "", "pg-uses");
      if (ownFile && file) recording.append(el("span", file.name, "pg-chosen"), choose("Change"));
      else if (ownFile) recording.append(choose("Choose a file\u2026"));
      else recording.append("A sample conversation");
      if (sample) {
        recording.append(" \xB7 ", ownFile ? link("Use the sample", () => {
          ownFile = false;
          audio = "recording";
          drawSetup();
        }) : link("Use your own file", () => picker.click()));
      }
      const situations = [
        ["recording", "A recording", [recording]],
        ["microphone", "In the room", ["Your microphone"]],
        ["call", "On a call", ["Your microphone and the call's tab"]]
      ];
      situations.forEach(([value, label, uses], i) => {
        grid.append(el("span", i === 0 ? "Audio" : "", "pg-audio-legend"));
        const input = Object.assign(el("input"), { type: "radio", name: "pg-audio", value, checked: audio === value });
        input.onchange = () => {
          audio = value;
          drawSetup();
        };
        const choice = el("label");
        choice.append(input, ` ${label}`);
        const beside = el("span", "", "pg-uses");
        beside.append(...uses);
        grid.append(choice, beside);
      });
      setup.append(grid, picker);
    };
    const refused = el("p", "", "pg-refused");
    const drawCompose = () => {
      compose.replaceChildren();
      refused.textContent = "";
      if (mode !== "typed") return;
      for (const speaker of speakers) {
        const label = speakerLabel(speaker);
        const form = el("form", "", "pg-message");
        const input = Object.assign(el("input"), { type: "text", placeholder: `${label}: type a message` });
        input.setAttribute("aria-label", `${label}'s message`);
        const sendButton = Object.assign(el("button", "Send"), { type: "submit" });
        form.append(el("span", label, "pg-who"), input, sendButton);
        form.onsubmit = async (event) => {
          event.preventDefault();
          const text = input.value.trim();
          if (!text || !transcriptId) return;
          const at = (/* @__PURE__ */ new Date()).toISOString();
          const added = await send(
            "POST",
            urlOf("addTranscriptEntry", transcriptId),
            { kind: "line", startedAt: at, endedAt: at, text, speaker },
            { "Idempotency-Key": crypto.randomUUID() }
          );
          refused.textContent = added.ok ? "" : `Not kept: ${added.body?.detail ?? `refused with ${added.status}`}`;
          if (added.ok) input.value = "";
          refresh();
        };
        compose.append(form);
      }
      compose.append(refused);
    };
    const drawNotices = () => {
      notices.replaceChildren(el("h2", "Things to notice"));
      for (const notice of NOTICES[mode] ?? []) {
        const item = el("details", "", "pg-notice");
        item.append(el("summary", notice.what));
        const when = el("p");
        when.append(el("strong", "When it happens: "), notice.when);
        const how = el("p");
        how.append(el("strong", "How to try it: "), notice.how);
        item.append(when, how);
        notices.append(item);
      }
    };
    const drawRows = (rows) => {
      transcript.replaceChildren(...rows.map((row) => {
        const item = el("li", "", `pg-row pg-${row.kind}`);
        if (row.time) item.append(el("time", new Date(row.time).toLocaleTimeString()));
        if (row.speaker) item.append(el("span", speakerLabel(row.speaker), "pg-who"));
        item.append(el("span", row.text, "pg-text"));
        if (row.kind === "heard") item.append(el("em", "still being transcribed, may change", "pg-note"));
        return item;
      }));
      transcript.scrollTop = transcript.scrollHeight;
    };
    const refresh = async () => {
      if (!transcriptId) return;
      const [entries, current, events] = await Promise.all([
        send("GET", `${urlOf("listTranscriptEntries", transcriptId)}?limit=500`),
        session ? send("GET", urlOf("getSession", session)) : send("GET", urlOf("getTranscript", transcriptId)),
        session ? send("GET", `${urlOf("listEvents")}?subject=${session}&limit=500`) : Promise.resolve({ body: { items: [] } })
      ]);
      drawRows(transcriptRows(entries.body?.items ?? [], lineInProgress(events.body?.items ?? [])));
      const state = current.body?.status;
      const said = (session ? states.session : states.transcript)[state];
      const why = state === "failed" ? (events.body?.items ?? []).filter((event) => event.type === "transcription.session.failed").at(-1)?.data?.reason : null;
      if (said) say(why ? `${said} The adapter said: ${why}` : said, stateName(state));
      if (state === "closed" || state === "failed") finish();
    };
    const finish = () => {
      clearInterval(polling);
      polling = null;
      offTheRecord = false;
      record.disabled = false;
      stop.disabled = false;
      showControls(false);
      start.textContent = "Start again";
    };
    start.onclick = async () => {
      start.disabled = true;
      offTheRecord = false;
      transcript.replaceChildren();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      try {
        if (mode === "spoken") {
          if (audio === "recording" && ownFile && !file) {
            say("Choose an audio file first.");
            return;
          }
          if (audio === "recording" && !ownFile) await loadSample();
          const created = await send("POST", urlOf("createSession"), bodyFor("createSession", spoken, now));
          if (!created.ok) {
            say(`Couldn't start: ${created.body?.detail ?? created.status}`);
            return;
          }
          session = created.body.id;
          const started = await send("POST", urlOf("startSession", session), {});
          if (!started.ok) {
            say(`Couldn't start: ${started.body?.detail ?? started.status}`);
            return;
          }
          transcriptId = started.body?.transcriptId ?? (await send("GET", urlOf("getSession", session))).body?.transcriptId;
        } else {
          session = null;
          const created = await send("POST", urlOf("createTranscript"), bodyFor("createTranscript", typed, now));
          if (!created.ok) {
            say(`Couldn't start: ${created.body?.detail ?? created.status}`);
            return;
          }
          transcriptId = created.body.id;
        }
        showControls(true);
        polling = setInterval(refresh, 400);
        refresh();
      } finally {
        start.disabled = false;
      }
    };
    record.onclick = async () => {
      const action = offTheRecord ? "resume" : "pause";
      const path = session ? urlOf(action === "pause" ? "pauseSession" : "resumeSession", session) : urlOf(action === "pause" ? "pauseTranscript" : "resumeTranscript", transcriptId);
      const body = action === "resume" ? { at: (/* @__PURE__ */ new Date()).toISOString(), consentGiven: true } : { at: (/* @__PURE__ */ new Date()).toISOString() };
      const done = await send("POST", path, body);
      if (!done.ok) {
        say(`Couldn't ${action}: ${done.body?.detail ?? done.status}`);
        return;
      }
      offTheRecord = !offTheRecord;
      showControls(true);
      refresh();
    };
    stop.onclick = async () => {
      record.disabled = true;
      stop.disabled = true;
      const path = session ? urlOf("stopSession", session) : urlOf("closeTranscript", transcriptId);
      await send("POST", path, { at: (/* @__PURE__ */ new Date()).toISOString() });
      await refresh();
    };
    const draw = () => {
      drawTabs();
      drawProfile();
      drawSetup();
      drawCompose();
      drawNotices();
      showControls(false);
      say(mode === "spoken" ? "Pick what to listen to, then Start." : "Start, then type a message.");
    };
    draw();
  }

  // packages/transcription/demos/index.js
  var demos = [
    {
      id: "conversation",
      title: "A conversation",
      description: "Two people talk or type, and the conversation is kept as a transcript.",
      mount: mountConversation
    }
  ];
  return __toCommonJS(index_exports);
})();
