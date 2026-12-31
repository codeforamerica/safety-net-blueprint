/**
 * Relationship resolver for x-relationship extensions.
 *
 * A set opts in by adding `x-relationship` to FK fields via overlays.
 * This module discovers those annotations and transforms the spec based
 * on the chosen relationship style.
 *
 * Resolution is intentionally build-time (overlay resolution), not request-time.
 * This produces static, predictable response shapes that enable type generation,
 * caching, and consistent client expectations.
 *
 * Supported styles:
 *   links-only  — adds a `links` object with URI references (default)
 *   expand      — replaces FK field with the related object schema (renamed: fooId → foo)
 *                 Applies to response schemas only. Request body schemas (POST/PUT/PATCH)
 *                 always use flat FKs regardless of the configured style.
 *
 * Planned (not yet implemented):
 *   include     — JSON:API-style sideloading
 *   embed       — always inline related resources
 *
 * Direction-aware expand:
 *   `expand` is for forward navigation (a resource pulling in its dependencies).
 *   When the global style is `expand`, the resolver detects back-references
 *   (child schemas pointing up at their parent in the URL hierarchy) and
 *   silently downgrades them to `links-only` so the scalar FK is preserved and
 *   the parent object is not inlined into every child. Authors can still opt
 *   in to upward inlining by setting `style: expand` per-field on a specific
 *   back-reference, but it requires a non-empty `fields` subset — otherwise
 *   the resolver errors at build time, because the unbounded recursive example
 *   expansion path can hang on circular data. With `fields` present, the
 *   bounded `buildExampleSubset` path is used and the expansion is honored
 *   silently. See safety-net-blueprint#324 for the design intent and
 *   `isBackReference`/`resolveRelationships` for the implementation.
 */

import { isReservedResource } from './contract-types.js';
import { schemaIndexOf } from './indexes.js';
import { relativeFile } from './ref-lookup.js';


/** What a record's links are, on every schema the build gives them. */
const LINKS_DESCRIPTION = 'Links to the records this one refers to.';

/** The context a document belongs to: its `info.x-domain`. */
const contextOf = (spec) => spec?.info?.['x-domain'] ?? null;

// =============================================================================
// Discovery
// =============================================================================

/**
 * Resolve an external $ref (e.g. './schemas/domain/tickets.yaml#/$defs/Foo')
 * to the $defs entry object it points at, using currentResults as the file map.
 *
 * Returns { properties, sourceFile, defName, sourceSchema } on success,
 * or an empty object if the file or anchor cannot be resolved.
 *
 * @param {string} ref - External $ref value
 * @param {Map<string, object>} currentResults - Map of relativePath → parsed spec
 * @returns {{ properties?: object, sourceFile?: string, defName?: string, sourceSchema?: object }}
 */
function resolveExternalDefRef(ref, currentResults) {
  const hashIdx = ref.indexOf('#');
  if (hashIdx === -1) return {};

  let filePart = ref.slice(0, hashIdx).replace(/^\.\//, '');
  const anchorPart = ref.slice(hashIdx + 1); // e.g. '/$defs/ApplicationMember'

  // Direct lookup first. If not found and the ref has leading ../ segments (i.e. the
  // spec lives in a subdirectory but currentResults keys are root-relative), strip the
  // leading ../ segments and retry. This handles nested directory structures where
  // tickets/tickets-openapi.yaml refs ../schemas/domain/tickets.yaml but the map key is
  // schemas/domain/tickets.yaml.
  let spec = currentResults.get(filePart);
  if (!spec && filePart.startsWith('../')) {
    const normalized = filePart.replace(/^(\.\.\/)+/, '');
    const candidate = currentResults.get(normalized);
    if (candidate) { spec = candidate; filePart = normalized; }
  }
  if (!spec) return {};

  // Navigate the anchor path: '/$defs/ApplicationMember' → spec.$defs.ApplicationMember
  const segments = anchorPart.split('/').filter(Boolean);
  let node = spec;
  for (const seg of segments) {
    if (!node || typeof node !== 'object') return {};
    node = node[seg];
  }

  if (!node || typeof node !== 'object') return {};

  return {
    properties: node.properties,
    sourceFile: filePart,
    defName: segments[segments.length - 1],
    sourceSchema: node
  };
}

/**
 * Walk components.schemas for properties annotated with x-relationship.
 *
 * Handles direct `properties`, inline `allOf` entries, and external `$ref`s
 * in `allOf` that point to domain schema `$defs`. Results include a
 * `sourceSchema` reference so transforms can mutate the right object.
 *
 * @param {object} spec - Parsed OpenAPI spec
 * @param {Map<string, object>} [currentResults] - Map of relativePath → parsed spec,
 *   used to follow external $refs into domain schema $defs
 * @returns {Array<{
 *   schemaName: string,
 *   propertyName: string,
 *   relationship: object,
 *   sourceFile: string|null,
 *   defName: string|null,
 *   sourceSchema: object|null
 * }>}
 */
function discoverRelationships(spec, currentResults = new Map()) {
  const results = [];
  const schemas = spec?.components?.schemas;
  if (!schemas) return results;

  for (const [schemaName, schema] of Object.entries(schemas)) {
    // Each source: { properties, sourceFile, defName, sourceSchema }
    // sourceFile/defName/sourceSchema are null for inline properties.
    const propertySources = [];

    if (schema.properties) {
      propertySources.push({ properties: schema.properties, sourceFile: null, defName: null, sourceSchema: null });
    }

    if (Array.isArray(schema.allOf)) {
      for (const entry of schema.allOf) {
        if (entry.properties) {
          propertySources.push({ properties: entry.properties, sourceFile: null, defName: null, sourceSchema: null });
        }
        // Follow external $refs to domain schema $defs
        if (entry.$ref && !entry.$ref.startsWith('#')) {
          const resolved = resolveExternalDefRef(entry.$ref, currentResults);
          if (resolved.properties) {
            propertySources.push(resolved);
          }
        }
      }
    }

    for (const { properties, sourceFile, defName, sourceSchema } of propertySources) {
      for (const [propertyName, propertyDef] of Object.entries(properties)) {
        if (propertyDef?.['x-relationship']) {
          results.push({
            schemaName,
            propertyName,
            relationship: propertyDef['x-relationship'],
            sourceFile,
            defName,
            sourceSchema
          });
        }
      }
    }
  }

  return results;
}

// =============================================================================
// Schema Index
// =============================================================================

/**
 * Every schema across the specs, by context and name (indexes.js
 * schemaIndexOf): where each is declared, for referring to it there when a
 * relationship expands to it. One name can be two contexts' schemas, so a relationship's
 * resource is found in its own context, or the one its `domain` names.
 *
 * @param {Map<string, object>|Array<[string, object]>} allSpecs - Map or entries of specFile → spec
 * @returns {import('./indexes.js').SchemaIndex}
 */
function buildSchemaIndex(allSpecs) {
  const entries = [];
  for (const [specFile, spec] of allSpecs instanceof Map ? allSpecs.entries() : allSpecs) {
    for (const schemaName of Object.keys(spec?.components?.schemas ?? {})) {
      entries.push([contextOf(spec), schemaName, { spec, specFile }]);
    }
  }
  return schemaIndexOf(entries);
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Derive a link/relationship name from an FK field name.
 * Strips trailing `Id` suffix: assignedToId → assignedTo, personId → person.
 * No suffix → returns as-is.
 *
 * @param {string} fkFieldName
 * @returns {string}
 */
function deriveLinkName(fkFieldName) {
  if (fkFieldName.endsWith('Id') && fkFieldName.length > 2) {
    return fkFieldName.slice(0, -2);
  }
  return fkFieldName;
}

/**
 * Derive the API base path for a resource name.
 * Converts PascalCase to kebab-case plural: User → /users, SupportAgent → /support-agents.
 *
 * @param {string} resource - Schema name (PascalCase)
 * @returns {string} Base path (e.g., '/users')
 */
function resourceNameToPath(resource) {
  const kebab = resource.replace(/([A-Z])/g, (m, c, offset) =>
    offset > 0 ? '-' + c.toLowerCase() : c.toLowerCase()
  );
  return `/${kebab}s`;
}

// =============================================================================
// Direction detection
// =============================================================================

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'];

/**
 * Find all URL paths in the spec that directly serve the given schema name.
 *
 * "Directly serves" means the schema is referenced by a `$ref` on an
 * operation's request body or response body (including inline array `items`).
 * Schemas reached only transitively — e.g., a `Member` referenced from inside
 * a `MemberList` wrapper served at a list endpoint — are not counted here.
 * The caller's intent is to find the path(s) that represent the schema's own
 * hierarchical position in the URL tree, not every place its bytes can appear.
 *
 * @param {object} spec - Parsed OpenAPI spec
 * @param {string} schemaName - Schema component name to locate
 * @returns {string[]} Distinct paths serving the schema (declaration order)
 */
function findPathsForSchema(spec, schemaName) {
  if (!spec || !spec.paths || typeof spec.paths !== 'object') return [];
  const refTarget = `#/components/schemas/${schemaName}`;
  const matches = [];
  for (const [path, pathItem] of Object.entries(spec.paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    if (pathItemReferencesSchema(pathItem, refTarget)) {
      matches.push(path);
    }
  }
  return matches;
}

function pathItemReferencesSchema(pathItem, refTarget) {
  for (const method of HTTP_METHODS) {
    const op = pathItem[method];
    if (!op || typeof op !== 'object') continue;
    if (op.requestBody && operationBodyMatches(op.requestBody, refTarget)) return true;
    if (op.responses) {
      for (const response of Object.values(op.responses)) {
        if (response && typeof response === 'object' && operationBodyMatches(response, refTarget)) {
          return true;
        }
      }
    }
  }
  return false;
}

function operationBodyMatches(bodyOrResponse, refTarget) {
  if (!bodyOrResponse?.content || typeof bodyOrResponse.content !== 'object') return false;
  for (const mediaType of Object.values(bodyOrResponse.content)) {
    if (!mediaType?.schema || typeof mediaType.schema !== 'object') continue;
    const schema = mediaType.schema;
    if (schema.$ref === refTarget) return true;
    if (schema.items && typeof schema.items === 'object' && schema.items.$ref === refTarget) return true;
  }
  return false;
}

/**
 * Determine whether `<containingSchema>.<fkField> → <targetResource>` is a
 * back-reference (child → parent) by URL-hierarchy inspection.
 *
 * A back-reference exists when the target's served path is a strict
 * structural prefix of the containing schema's served path — i.e., the
 * containing schema sits below the target in the URL tree, separated by at
 * least one path parameter segment. Path parameters are compared structurally,
 * so `{applicationId}` and `{appId}` are treated as equivalent.
 *
 * Defaults to forward (false) when either schema has no served path, when
 * they share the same path, when they are siblings or unrelated, or when
 * the schemas reference each other (self-reference).
 *
 * @param {object} spec - Parsed OpenAPI spec
 * @param {string} containingSchemaName - Schema that carries the FK field
 * @param {string} targetResourceName - Resource the FK points at
 * @param {string[]} [warnings] - Optional accumulator for ambiguity warnings
 * @returns {boolean} true when classification is a back-reference
 */
function isBackReference(spec, containingSchemaName, targetResourceName, warnings) {
  if (containingSchemaName === targetResourceName) return false;
  const containingPaths = findPathsForSchema(spec, containingSchemaName);
  const targetPaths = findPathsForSchema(spec, targetResourceName);
  if (containingPaths.length === 0 || targetPaths.length === 0) return false;

  if (Array.isArray(warnings)) {
    if (targetPaths.length > 1 && !pathsAreItemCollectionVariants(targetPaths)) {
      warnings.push(
        `${targetResourceName} is served at multiple paths (${targetPaths.join(', ')}); direction detection picked the shortest.`
      );
    }
    if (containingPaths.length > 1 && !pathsAreItemCollectionVariants(containingPaths)) {
      warnings.push(
        `${containingSchemaName} is served at multiple paths (${containingPaths.join(', ')}); direction detection picked the shortest.`
      );
    }
  }

  const targetPath = pickCanonicalPath(targetPaths);
  const containingPath = pickCanonicalPath(containingPaths);
  return pathIsStrictPrefix(targetPath, containingPath);
}

function pickCanonicalPath(paths) {
  return [...paths].sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    return a < b ? -1 : a > b ? 1 : 0;
  })[0];
}

/**
 * Decide whether all paths in the set represent the same hierarchical
 * position. A resource is commonly served at several related paths — its
 * collection (`/foo`), its item (`/foo/{id}`), and any number of action
 * endpoints attached to the item (`/foo/{id}/submit`, `/foo/{id}/close`).
 * Because `findPathsForSchema` only returns paths whose request/response
 * directly $refs the same schema, all paths in the input list serve the same
 * resource by construction; the only question is whether they share a common
 * hierarchical root.
 *
 * Returns true when the paths share at least one common initial segment
 * (so they're related representations of the same resource); false when they
 * diverge at the root (genuinely separate access points, e.g. `/users/{id}`
 * vs `/admin/users/{id}`).
 */
function pathsAreItemCollectionVariants(paths) {
  if (paths.length < 2) return false;
  const allSegs = paths.map(pathSegments);
  const minLen = Math.min(...allSegs.map(s => s.length));
  for (let i = 0; i < minLen; i++) {
    const seg = allSegs[0][i];
    for (let j = 1; j < allSegs.length; j++) {
      if (!segmentMatches(allSegs[j][i], seg)) return false;
    }
  }
  return true;
}

function pathIsStrictPrefix(maybePrefix, fullPath) {
  const prefixSegs = pathSegments(maybePrefix);
  const fullSegs = pathSegments(fullPath);
  if (prefixSegs.length === 0 || fullSegs.length <= prefixSegs.length) return false;
  for (let i = 0; i < prefixSegs.length; i++) {
    if (!segmentMatches(prefixSegs[i], fullSegs[i])) return false;
  }
  return true;
}

function pathSegments(path) {
  if (typeof path !== 'string') return [];
  return path.split('/').filter(Boolean);
}

function segmentMatches(a, b) {
  if (a === b) return true;
  if (a.startsWith('{') && a.endsWith('}') && b.startsWith('{') && b.endsWith('}')) return true;
  return false;
}

// =============================================================================
// Style Transforms
// =============================================================================

/**
 * Apply links-only style to a schema.
 * Adds a `links` property with URI entries for each annotated FK field.
 *
 * @param {object} schema - The schema object (mutated in place)
 * @param {Array<{ propertyName: string, relationship: object }>} fields - Annotated FK fields
 */
function applyLinksOnly(schema, fields) {
  // Find the properties object (direct or inside allOf)
  const propertiesObj = findPropertiesObject(schema);
  if (!propertiesObj) return;

  // Build links entries
  const linkProperties = {};
  for (const { propertyName, relationship } of fields) {
    const linkName = deriveLinkName(propertyName);
    linkProperties[linkName] = {
      type: 'string',
      format: 'uri-reference',
      description: relationship.resource === 'Polymorphic'
        ? `Link to the related record, of the kind ${relationship.discriminator?.propertyName ?? 'its type field'} names.`
        : `Link to the related ${relationship.resource} resource.`
    };
  }

  // Add or merge into existing links property
  if (propertiesObj.links) {
    Object.assign(propertiesObj.links.properties || {}, linkProperties);
    propertiesObj.links.description ??= LINKS_DESCRIPTION;
  } else {
    propertiesObj.links = {
      type: 'object',
      readOnly: true,
      description: LINKS_DESCRIPTION,
      properties: linkProperties
    };
  }

}

/**
 * Apply expand style to a schema.
 * Adds the related object beside the FK field (fooId, and foo), keeping the
 * FK, so whatever reads the record — a client, or a state machine step that
 * called the operation — finds the id under the same name whatever the
 * deployment's style.
 * Resolution is build-time: the expanded object is always present, no query param needed.
 *
 * For full-object expand (no fields list), the expanded field is a $ref to the
 * related schema where it's declared: `#/components/schemas/<name>` in this
 * document, or the relative path to the document that declares it, as one
 * OpenAPI document refers to another. Copying it here instead would resolve
 * its own relative refs from the wrong folder, and give way to a schema of
 * the same name this document already has.
 *
 * @param {string} schemaName - Name of the schema being transformed (for warnings)
 * @param {object} schema - The schema object (mutated in place)
 * @param {Array<{ propertyName: string, relationship: object }>} fields - Annotated FK fields
 * @param {import('./indexes.js').SchemaIndex} schemaIndex - Schemas by context and name
 * @param {string[]} warnings - Warning accumulator
 * @param {object} spec - The document being transformed
 * @param {string|null} specPath - Its path within the set, which a ref to
 *   another document is relative to
 */
function applyExpand(schemaName, schema, fields, schemaIndex, warnings, spec, specPath) {
  for (const { propertyName, relationship, sourceSchema, inheritedFrom } of fields) {
    // The resource is in this document's context, or the one its domain names.
    const context = relationship.domain ?? contextOf(spec);
    // Build the expanded schema
    let expandedSchema;
    if (relationship.fields && Array.isArray(relationship.fields)) {
      // Inline subset: pick specific fields from the target schema
      const subsetProperties = buildSubsetProperties(
        relationship.resource, context, relationship.fields, schemaIndex, warnings
      );
      expandedSchema = {
        type: 'object',
        description: `Expanded ${relationship.resource} (subset).`,
        properties: subsetProperties
      };
    } else {
      // A $ref to the schema where it's declared.
      const targetInfo = schemaIndex.get(context, relationship.resource);
      if (targetInfo) {
        const pointer = `#/components/schemas/${relationship.resource}`;
        if (targetInfo.spec === spec) {
          expandedSchema = { $ref: pointer };
        } else {
          if (!specPath) {
            throw new Error(`${schemaName}.${propertyName} expands to ${relationship.resource} in another document, and this document's path isn't known to refer to it from.`);
          }
          expandedSchema = { $ref: `${relativeFile(specPath, targetInfo.specFile)}${pointer}` };
        }
      } else {
        warnings.push(
          `Resource "${relationship.resource}" not found in schema index for expand on ${schemaName}.${propertyName}`
        );
        expandedSchema = { type: 'object', description: `Expanded ${relationship.resource}.` };
      }
    }

    // Preserve x-relationship on the expanded field so the mock can identify
    // it as an expand-style relationship at request time. Always set style: expand
    // explicitly so the mock doesn't need to know the global default.
    expandedSchema['x-relationship'] = { ...relationship, style: 'expand' };

    const expandedFieldName = deriveLinkName(propertyName);

    // Where the FK is required, the expanded record is too.
    const requireBeside = (s) => {
      if (Array.isArray(s?.required) && s.required.includes(propertyName) && !s.required.includes(expandedFieldName)) {
        s.required.push(expandedFieldName);
      }
    };

    if (inheritedFrom) {
      // FK lives in a schema a request body reaches, which keeps it plain.
      // The expanded field goes in this read schema's own part, required
      // here when the FK is required there.
      ownProperties(schema)[expandedFieldName] = expandedSchema;
      const requiredThere = (inheritedFrom.required ?? []).includes(propertyName)
        || (inheritedFrom.allOf ?? []).some((part) => (part?.required ?? []).includes(propertyName));
      if (requiredThere) {
        schema.required = schema.required ?? [];
        if (!schema.required.includes(expandedFieldName)) schema.required.push(expandedFieldName);
      }
    } else if (sourceSchema) {
      // FK lives in a domain schema $defs entry, and stays there. The expanded
      // field goes in the OpenAPI spec's inline allOf properties block so the
      // $ref target resolves in the correct namespace.
      requireBeside(sourceSchema);
      const inlineProps = findPropertiesObject(schema);
      if (inlineProps) {
        inlineProps[expandedFieldName] = expandedSchema;
      }
      for (const s of [schema, ...(Array.isArray(schema.allOf) ? schema.allOf : [])]) requireBeside(s);
    } else {
      // FK lives inline in the OpenAPI spec: the expanded field goes beside it.
      const propertySources = schema.properties ? [schema.properties] : [];
      if (Array.isArray(schema.allOf)) {
        for (const entry of schema.allOf) {
          if (entry.properties) propertySources.push(entry.properties);
        }
      }

      for (const props of propertySources) {
        if (propertyName in props) {
          props[expandedFieldName] = expandedSchema;
          break;
        }
      }

      for (const s of [schema, ...(Array.isArray(schema.allOf) ? schema.allOf : [])]) requireBeside(s);
    }
  }
}

/**
 * Build subset properties by picking fields from the target schema.
 * Supports dot notation to reach into related resources (e.g., "case.application.name").
 * Each dot-path segment must correspond to an FK field with an x-relationship annotation.
 * Recursion terminates naturally when all paths are reduced to simple field names.
 *
 * @param {string} resourceName - Schema to pick fields from
 * @param {string[]} fields - Field names or dot paths (e.g., ['id', 'case.application.name'])
 * @param {string|null} context - The context the resource is in
 * @param {import('./indexes.js').SchemaIndex} schemaIndex - Schemas by context and name
 * @param {string[]} warnings - Warning accumulator
 * @returns {object} Properties object suitable for use in an inline object schema
 */
function buildSubsetProperties(resourceName, context, fields, schemaIndex, warnings) {
  const properties = {};
  const targetInfo = schemaIndex.get(context, resourceName);
  const targetSchema = targetInfo?.spec.components?.schemas?.[resourceName];
  const targetProperties = targetSchema ? gatherAllProperties(targetSchema, targetInfo.spec) : {};

  // Separate simple fields from dot-notation paths, grouping by first segment
  const simpleFields = [];
  const nestedGroups = new Map(); // expandedName → subpaths[]

  for (const field of fields) {
    const dotIdx = field.indexOf('.');
    if (dotIdx === -1) {
      simpleFields.push(field);
    } else {
      const head = field.slice(0, dotIdx);
      const tail = field.slice(dotIdx + 1);
      if (!nestedGroups.has(head)) nestedGroups.set(head, []);
      nestedGroups.get(head).push(tail);
    }
  }

  // Simple fields: deep-copy from target schema
  for (const field of simpleFields) {
    if (targetProperties[field]) {
      properties[field] = JSON.parse(JSON.stringify(targetProperties[field]));
    } else {
      properties[field] = { type: 'string' };
      if (targetInfo) {
        warnings.push(`Field "${field}" not found on ${resourceName} schema; using generic string type`);
      }
    }
  }

  // Dot-notation groups: find the FK relationship and recurse
  for (const [head, subpaths] of nestedGroups) {
    // Find a property where deriveLinkName(propName) === head and has x-relationship
    const fkEntry = Object.entries(targetProperties).find(
      ([propName, propDef]) => deriveLinkName(propName) === head && propDef?.['x-relationship']
    );

    if (!fkEntry) {
      warnings.push(
        `No x-relationship field found for "${head}" on ${resourceName}; cannot resolve dot-notation path`
      );
      continue;
    }

    const [, fkPropDef] = fkEntry;
    const nestedResource = fkPropDef['x-relationship'].resource;
    // In the context the nested relationship names, or the resource's own.
    const nestedContext = fkPropDef['x-relationship'].domain ?? contextOf(targetInfo?.spec);
    const subsetProperties = buildSubsetProperties(nestedResource, nestedContext, subpaths, schemaIndex, warnings);

    properties[head] = {
      type: 'object',
      description: `Expanded ${nestedResource} (subset).`,
      properties: subsetProperties
    };
  }

  return properties;
}

/**
 * Gather all properties from a schema, including those in allOf entries.
 */
function gatherAllProperties(schema, spec, seen = new Set()) {
  const properties = {};
  if (!schema || seen.has(schema)) return properties;
  seen.add(schema);

  // A part of the schema written as a reference into the same document — a
  // resource's `allOf` including its `Writable` fields — is followed, so a
  // field declared there is found with its own type.
  const local = schema.$ref?.match(/^#\/components\/schemas\/(.+)$/);
  if (local) return gatherAllProperties(spec?.components?.schemas?.[local[1]], spec, seen);

  if (schema.properties) {
    Object.assign(properties, schema.properties);
  }

  if (Array.isArray(schema.allOf)) {
    for (const entry of schema.allOf) {
      Object.assign(properties, gatherAllProperties(entry, spec, seen));
    }
  }

  return properties;
}

/**
 * Find the properties object in a schema (direct or first allOf entry with properties).
 */
function findPropertiesObject(schema) {
  if (schema.properties) return schema.properties;

  if (Array.isArray(schema.allOf)) {
    for (const entry of schema.allOf) {
      if (entry.properties) return entry.properties;
    }
  }

  return null;
}

/**
 * Find a specific property definition in a schema (direct or allOf).
 */
function findProperty(schema, propertyName) {
  if (schema.properties?.[propertyName]) {
    return schema.properties[propertyName];
  }

  if (Array.isArray(schema.allOf)) {
    for (const entry of schema.allOf) {
      if (entry.properties?.[propertyName]) {
        return entry.properties[propertyName];
      }
    }
  }

  return null;
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * The relationships a read schema takes from the schemas it composes that a
 * request body reaches: for Ticket, `allOf: [TicketWritable, …]`, the fields
 * TicketWritable declares, as Ticket's own. Followed through `allOf` as long
 * as the composed schema is one a request body reaches. A field the read
 * schema declares itself is its own, and not inherited.
 *
 * @param {object} spec
 * @param {Array<object>} relationships - From discoverRelationships
 * @param {Set<string>} requestSchemaNames
 * @returns {Array<object>} Relationships on the read schemas, each with the
 *   schema it was declared in as `inheritedFrom`
 */
function inheritedRelationships(spec, relationships, requestSchemaNames) {
  const schemas = spec.components?.schemas ?? {};
  const declaredIn = new Map();
  for (const rel of relationships) {
    if (!declaredIn.has(rel.schemaName)) declaredIn.set(rel.schemaName, []);
    declaredIn.get(rel.schemaName).push(rel);
  }
  const localRef = (entry) => (typeof entry?.$ref === 'string' ? entry.$ref.match(/^#\/components\/schemas\/(.+)$/)?.[1] : null);
  const result = [];
  for (const [readName, readSchema] of Object.entries(schemas)) {
    if (requestSchemaNames.has(readName) || !Array.isArray(readSchema?.allOf)) continue;
    const own = new Set(Object.keys(gatherOwnProperties(readSchema)));
    const seen = new Set();
    const walk = (name) => {
      if (seen.has(name) || !requestSchemaNames.has(name)) return;
      seen.add(name);
      for (const rel of declaredIn.get(name) ?? []) {
        if (own.has(rel.propertyName) || result.some((r) => r.schemaName === readName && r.propertyName === rel.propertyName)) continue;
        result.push({ ...rel, schemaName: readName, sourceFile: null, defName: null, sourceSchema: null, inheritedFrom: schemas[name] });
      }
      for (const entry of schemas[name]?.allOf ?? []) {
        const next = localRef(entry);
        if (next) walk(next);
      }
    };
    for (const entry of readSchema.allOf) {
      const name = localRef(entry);
      if (name) walk(name);
    }
  }
  return result;
}

/** The properties a schema declares itself: its own, and its inline `allOf` parts'. */
function gatherOwnProperties(schema) {
  const props = { ...(schema.properties ?? {}) };
  for (const entry of schema.allOf ?? []) {
    if (entry && !entry.$ref && entry.properties) Object.assign(props, entry.properties);
  }
  return props;
}

/**
 * The properties of a schema's own part, made when it has none: its
 * `properties`, or those of its first inline `allOf` part.
 */
function ownProperties(schema) {
  const found = findPropertiesObject(schema);
  if (found) return found;
  if (!Array.isArray(schema.allOf)) {
    schema.properties = {};
    return schema.properties;
  }
  const part = { type: 'object', properties: {} };
  schema.allOf.push(part);
  return part.properties;
}

/**
 * The schemas a request body reaches: the one an operation names as its body,
 * and every schema of the document that one refers to, through `allOf`,
 * properties, items and the rest. A set-wide style is response-only, so a
 * create or update body that composes a `{Resource}Writable` base keeps the
 * plain ids that base declares.
 *
 * @param {object} spec - Parsed OpenAPI spec
 * @returns {Set<string>}
 */
function collectRequestSchemaNames(spec) {
  const schemas = spec.components?.schemas ?? {};
  const names = new Set();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const local = typeof node.$ref === 'string' ? node.$ref.match(/^#\/components\/schemas\/(.+)$/) : null;
    if (local) {
      if (names.has(local[1])) return;
      names.add(local[1]);
      visit(schemas[local[1]]);
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== '$ref' && key !== 'x-relationship' && typeof value === 'object') visit(value);
    }
  };
  for (const pathItem of Object.values(spec.paths || {})) {
    for (const operation of Object.values(pathItem ?? {})) {
      if (!operation || typeof operation !== 'object') continue;
      for (const media of Object.values(operation.requestBody?.content ?? {})) visit(media?.schema);
    }
  }
  return names;
}

// =============================================================================
// Main Transform
// =============================================================================

const SUPPORTED_STYLES = ['links-only', 'expand'];
const PLANNED_STYLES = ['include', 'embed'];

/**
 * Resolve x-relationship annotations in a spec.
 *
 * For each annotated FK field, applies the appropriate style transform.
 * Per-field `style` overrides the global style.
 *
 * @param {object} spec - Parsed OpenAPI spec (deep-cloned before calling)
 * @param {string} globalStyle - Default style from config (default: 'links-only')
 * @param {Map} schemaIndex - Schema index from buildSchemaIndex()
 * @returns {{ result: object, warnings: string[], expandRenames: Array, linksData: Array, decisions: object }}
 *   expandRenames: fields that were expanded, for use with resolveExampleRelationships
 *   linksData: fields that got links-only treatment, for use with resolveExampleRelationships
 *   decisions: per-schema record of how each annotated FK was treated, suitable for
 *     verbose summary reporting via summarizeResolverDecisions
 */
function resolveRelationships(spec, globalStyle = 'links-only', schemaIndex = schemaIndexOf([]), currentResults = new Map(), specPath = null) {
  const warnings = [];
  const expandRenames = [];
  const linksData = [];
  const decisions = {};

  // Validate global style
  if (PLANNED_STYLES.includes(globalStyle)) {
    throw new Error(
      `Style "${globalStyle}" is not yet implemented. Supported styles: ${SUPPORTED_STYLES.join(', ')}.`
    );
  }

  const relationships = discoverRelationships(spec, currentResults);
  if (relationships.length === 0) {
    return { result: spec, warnings, expandRenames, linksData, decisions };
  }

  // Collect the schemas a request body reaches. Expand is a response-only
  // transform — POST/PUT/PATCH bodies send flat FKs (memberId: uuid), not
  // expanded objects. Applying expand to request schemas breaks writes, and
  // that includes a base the bodies compose, such as TicketWritable.
  const requestSchemaNames = collectRequestSchemaNames(spec);

  // Warn about unknown resource references. Reserved values name no schema by
  // definition, so looking for one and reporting it missing is noise.
  for (const { schemaName, propertyName, relationship } of relationships) {
    if (
      relationship.resource &&
      !isReservedResource(relationship.resource) &&
      !schemaIndex.has(relationship.domain ?? contextOf(spec), relationship.resource)
    ) {
      warnings.push(
        `${schemaName}.${propertyName}: resource "${relationship.resource}" not found in any loaded spec`
      );
    }
  }

  // A read schema that composes one a request body reaches, as Ticket
  // composes TicketWritable, takes the set's style for that schema's fields
  // in its own part, so a read adds the related record while the request
  // bodies keep plain ids. A field's own style stays where it's declared.
  const inherited = inheritedRelationships(spec, relationships, requestSchemaNames);

  // Group by schema for batch processing
  const bySchema = new Map();
  for (const rel of [...relationships, ...inherited]) {
    if (!bySchema.has(rel.schemaName)) {
      bySchema.set(rel.schemaName, []);
    }
    bySchema.get(rel.schemaName).push(rel);
  }

  // Process each schema
  for (const [schemaName, fields] of bySchema) {
    const schema = spec.components.schemas[schemaName];

    // Partition fields by effective style
    const linksOnlyFields = [];
    const expandFields = [];

    // Schemas a request body reaches never get the set's style — they send
    // flat FKs to the server. Their fields get it on the read schemas that
    // compose them instead (inheritedRelationships).
    const isRequestSchema = requestSchemaNames.has(schemaName);

    if (!decisions[schemaName]) {
      decisions[schemaName] = {
        expandedForward: [],
        expandedExplicitBackRef: [],
        backRefsDowngraded: [],
        linksOnly: []
      };
    }

    for (const field of fields) {
      const isExplicitStyle = !!field.relationship.style;
      let effectiveStyle = field.relationship.style ?? globalStyle ?? null;
      let wasBackRefDowngrade = false;
      let wasExplicitBackRefOverride = false;

      // No style configured — annotation is metadata only; leave FK field as-is.
      if (effectiveStyle == null) continue;

      // A reserved resource names no schema, so there is nothing to expand:
      // applying a style would replace a usable scalar FK with an empty
      // object, and the field is left alone. The one exception is a
      // polymorphic reference that asks for links-only — a link needs only
      // where the record is read, which its type field says, record by record.
      const linkedPolymorphic = field.relationship.resource === 'Polymorphic' && field.relationship.style === 'links-only';
      if (isReservedResource(field.relationship.resource) && !linkedPolymorphic) continue;

      // Request schemas send flat FKs to the server. Expand (and links-only)
      // are response-only transforms — applying them to a request body breaks
      // writes. If the style came from the global default rather than an
      // explicit per-field annotation, treat the x-relationship as metadata
      // only and leave the FK field as a plain scalar.
      if (isRequestSchema && !isExplicitStyle) continue;
      // Inherited only for the set's style; with none, there is nothing to write.
      if (field.inheritedFrom && isExplicitStyle) continue;

      if (PLANNED_STYLES.includes(effectiveStyle)) {
        throw new Error(
          `Style "${effectiveStyle}" is not yet implemented. Supported styles: ${SUPPORTED_STYLES.join(', ')}.`
        );
      }

      // `fields`, when present, must be a non-empty array. An empty array
      // would produce `type: object, properties: {}` in the schema and `{}`
      // in example data — never a useful configuration.
      if (field.relationship.fields !== undefined) {
        if (!Array.isArray(field.relationship.fields) || field.relationship.fields.length === 0) {
          throw new Error(
            `${field.schemaName}.${field.propertyName}: x-relationship.fields must be a non-empty array (got ${JSON.stringify(field.relationship.fields)}).`
          );
        }
      }

      // Direction gate: `expand` is for forward navigation (resource → its
      // dependencies). Applying it to a back-reference (child → parent) would
      // inline the parent object into the child and, transitively, into every
      // place the child appears — never the design intent. When the global
      // default would expand a back-reference, silently downgrade to
      // `links-only`. When an author explicitly opted into expand on a
      // back-reference, require `fields` so example expansion takes the
      // bounded `buildExampleSubset` path; without it the recursive
      // `resolveExampleRelationships` path could hang on circular data
      // (e.g. mutual expand: A → B and B → A).
      if (effectiveStyle === 'expand') {
        const isBackRef = isBackReference(spec, field.schemaName, field.relationship.resource, warnings);
        if (isBackRef) {
          if (isExplicitStyle) {
            if (!field.relationship.fields) {
              throw new Error(
                `${field.schemaName}.${field.propertyName}: explicit style: expand on a back-reference requires a non-empty fields array. Without fields, recursive example expansion can hang on circular data; with fields, expansion is bounded by the dot-notation depth. See safety-net-blueprint#324.`
              );
            }
            wasExplicitBackRefOverride = true;
          } else {
            effectiveStyle = 'links-only';
            wasBackRefDowngrade = true;
          }
        }
      }

      const decisionRecord = {
        propertyName: field.propertyName,
        resource: field.relationship.resource
      };
      if (wasBackRefDowngrade) {
        decisions[schemaName].backRefsDowngraded.push(decisionRecord);
      } else if (wasExplicitBackRefOverride) {
        decisions[schemaName].expandedExplicitBackRef.push(decisionRecord);
      } else if (effectiveStyle === 'expand') {
        decisions[schemaName].expandedForward.push(decisionRecord);
      } else {
        decisions[schemaName].linksOnly.push(decisionRecord);
      }

      if (effectiveStyle === 'expand') {
        expandFields.push(field);
      } else {
        linksOnlyFields.push(field);
      }
    }

    if (linksOnlyFields.length > 0) {
      if (linksOnlyFields.some((field) => field.inheritedFrom)) ownProperties(schema);
      applyLinksOnly(schema, linksOnlyFields);

      for (const field of linksOnlyFields) {
        // Example records get links by one base path per field, which a
        // polymorphic reference doesn't have.
        if (field.relationship.resource === 'Polymorphic') continue;
        linksData.push({
          propertyName: field.propertyName,
          linkName: deriveLinkName(field.propertyName),
          resource: field.relationship.resource,
          basePath: resourceNameToPath(field.relationship.resource)
        });
      }
    }

    if (expandFields.length > 0) {
      applyExpand(schemaName, schema, expandFields, schemaIndex, warnings, spec, specPath);

      for (const field of expandFields) {
        expandRenames.push({
          schemaName: field.schemaName,
          propertyName: field.propertyName,
          expandedFieldName: deriveLinkName(field.propertyName),
          resource: field.relationship.resource,
          fields: field.relationship.fields || null
        });
      }
    }
  }

  // Surface schema-level cycles in the full-schema expand graph. Mutual
  // forward refs (A.b → B and B.a → A, both expand, neither with `fields`)
  // produce circular `$ref`s in the built spec — valid OpenAPI, but most
  // code generators and doc tools choke on it. `fields`-subset expansions
  // are bounded by dot-notation depth and don't contribute to this graph.
  const cycles = detectExpandCycles(expandRenames);
  for (const cycle of cycles) {
    warnings.push(
      `Circular full-schema expand: ${cycle.join(' → ')}. ` +
      `Generated clients and documentation tools may not handle the resulting circular $refs. ` +
      `Add a fields subset to at least one edge to break the cycle.`
    );
  }

  return { result: spec, warnings, expandRenames, linksData, decisions };
}

/**
 * Find cycles in the full-schema expand graph (entries with no `fields`).
 * Returns an array of cycles, each represented as a list of schema names
 * starting and ending with the same node (e.g. ['A', 'B', 'A']).
 */
function detectExpandCycles(expandRenames) {
  const adjacency = new Map();
  for (const { schemaName, resource, fields } of expandRenames) {
    if (fields) continue;
    if (!schemaName) continue;
    if (!adjacency.has(schemaName)) adjacency.set(schemaName, new Set());
    adjacency.get(schemaName).add(resource);
  }

  const cycles = [];
  const seenCycles = new Set();
  const visited = new Set();

  const walk = (node, path, onStack) => {
    onStack.add(node);
    path.push(node);
    const neighbors = adjacency.get(node);
    if (neighbors) {
      for (const next of neighbors) {
        if (onStack.has(next)) {
          const cycleStart = path.indexOf(next);
          const cycle = [...path.slice(cycleStart), next];
          const key = canonicalizeCycle(cycle);
          if (!seenCycles.has(key)) {
            seenCycles.add(key);
            cycles.push(cycle);
          }
        } else if (!visited.has(next)) {
          walk(next, path, onStack);
        }
      }
    }
    path.pop();
    onStack.delete(node);
    visited.add(node);
  };

  for (const node of adjacency.keys()) {
    if (!visited.has(node)) walk(node, [], new Set());
  }

  return cycles;
}

function canonicalizeCycle(cycle) {
  const ring = cycle.slice(0, -1);
  let minIdx = 0;
  for (let i = 1; i < ring.length; i++) {
    if (ring[i] < ring[minIdx]) minIdx = i;
  }
  const rotated = [...ring.slice(minIdx), ...ring.slice(0, minIdx)];
  return rotated.join('→');
}

/**
 * Convert a `decisions` map (as returned by resolveRelationships) into a
 * per-schema count summary suitable for verbose logging.
 *
 * Each schema entry reports:
 *   - expandedForward: number of forward FK fields expanded
 *   - expandedExplicitBackRef: number of back-refs expanded via per-field override
 *   - backRefsDowngraded: number of back-refs the direction gate kept as scalar
 *   - linksOnly: number of fields rendered as links-only
 *   - total: sum of all four (equals the number of annotated fields on the schema)
 *
 * @param {object} decisions - Per-schema decision arrays
 * @returns {object} Per-schema count summary keyed by schemaName
 */
function summarizeResolverDecisions(decisions) {
  const summary = {};
  for (const [schemaName, perSchema] of Object.entries(decisions || {})) {
    const expandedForward = perSchema.expandedForward.length;
    const expandedExplicitBackRef = perSchema.expandedExplicitBackRef.length;
    const backRefsDowngraded = perSchema.backRefsDowngraded.length;
    const linksOnly = perSchema.linksOnly.length;
    summary[schemaName] = {
      expandedForward,
      expandedExplicitBackRef,
      backRefsDowngraded,
      linksOnly,
      total: expandedForward + expandedExplicitBackRef + backRefsDowngraded + linksOnly
    };
  }
  return summary;
}

// =============================================================================
// Example Transform
// =============================================================================

/**
 * Build a flat index of id → record across multiple example data objects.
 * Used by resolveExampleRelationships to look up related resources by UUID.
 *
 * @param {object[]} allExamplesData - Array of parsed examples YAML objects
 * @returns {Map<string, object>}
 */
function buildExamplesIndex(allExamplesData) {
  const index = new Map();
  for (const examplesData of allExamplesData) {
    if (!examplesData || typeof examplesData !== 'object') continue;
    for (const record of Object.values(examplesData)) {
      if (record && typeof record === 'object' && record.id) {
        index.set(record.id, record);
      }
    }
  }
  return index;
}

/**
 * Build a subset of an example record according to a fields list that may include
 * dot-notation paths (e.g., ['id', 'case.application.name']).
 *
 * For each dot-notation path, finds the FK field in the record by matching
 * deriveLinkName(fkField) === firstSegment, looks up the related record by UUID
 * from the examples index, and recurses with the remaining path segments.
 * Recursion terminates naturally when all paths are reduced to simple field names.
 *
 * @param {object} record - The example record to pick fields from
 * @param {string[]} fields - Field names or dot paths
 * @param {Map<string, object>} examplesIndex - id → record across all example files
 * @param {string} context - Path string for warning messages
 * @param {string[]} warnings - Warning accumulator
 * @returns {object}
 */
function buildExampleSubset(record, fields, examplesIndex, context, warnings) {
  const subset = {};
  const simpleFields = [];
  const nestedGroups = new Map(); // head → subpaths[]

  for (const field of fields) {
    const dotIdx = field.indexOf('.');
    if (dotIdx === -1) {
      simpleFields.push(field);
    } else {
      const head = field.slice(0, dotIdx);
      const tail = field.slice(dotIdx + 1);
      if (!nestedGroups.has(head)) nestedGroups.set(head, []);
      nestedGroups.get(head).push(tail);
    }
  }

  for (const field of simpleFields) {
    if (field in record) subset[field] = record[field];
  }

  for (const [head, subpaths] of nestedGroups) {
    // Find the FK field: deriveLinkName(fkField) === head
    const fkField = Object.keys(record).find(k => deriveLinkName(k) === head && k !== head);

    if (!fkField) {
      warnings.push(`${context}: no FK field found for "${head}"; cannot resolve dot-notation path`);
      continue;
    }

    const uuid = record[fkField];
    if (!uuid) {
      subset[head] = null;
      continue;
    }

    const relatedRecord = examplesIndex.get(uuid);
    if (!relatedRecord) {
      warnings.push(`${context}.${head}: no example found with id "${uuid}"`);
      subset[head] = uuid; // best effort: preserve raw UUID
      continue;
    }

    subset[head] = buildExampleSubset(relatedRecord, subpaths, examplesIndex, `${context}.${head}`, warnings);
  }

  return subset;
}

/**
 * Transform example records to match expand-style field renames and links-only additions.
 *
 * For each expand rename, finds example records that have the FK field,
 * looks up the related resource by UUID from the examples index, and
 * replaces the FK value with the full joined object (or a subset if
 * `fields` was specified on the relationship). Fields may include dot-notation
 * paths to reach into related resources (e.g., 'case.application.name').
 *
 * For each links-only entry, adds a `links` object to example records with
 * URI values derived from the FK field value (e.g., assignedToId → links.assignedTo: "/users/{id}").
 *
 * @param {object} examplesData - Parsed examples YAML (key → record)
 * @param {Array<{ propertyName, expandedFieldName, resource, fields }>} expandRenames
 * @param {Map<string, object>} examplesIndex - id → record across all example files
 * @param {Array<{ propertyName, linkName, resource, basePath }>} linksData
 * @param {Set<string>} [seen] - Record ids already in the current expansion chain;
 *   used to break cycles in full-schema (no-fields) expansion. Callers should
 *   omit this — it is populated on recursive descent.
 * @returns {{ result: object, warnings: string[] }}
 */
function resolveExampleRelationships(examplesData, expandRenames, examplesIndex, linksData = [], seen = new Set()) {
  if (!examplesData || (expandRenames.length === 0 && linksData.length === 0)) {
    return { result: examplesData, warnings: [] };
  }

  const warnings = [];
  const result = JSON.parse(JSON.stringify(examplesData));

  for (const [exampleName, record] of Object.entries(result)) {
    if (!record || typeof record !== 'object') continue;

    for (const { propertyName, expandedFieldName, resource, fields } of expandRenames) {
      if (!(propertyName in record)) continue;

      // The FK stays beside the expanded record, as it does in the schema.
      const fkValue = record[propertyName];

      if (!fkValue) {
        record[expandedFieldName] = null;
        continue;
      }

      const relatedRecord = examplesIndex.get(fkValue);

      if (!relatedRecord) {
        warnings.push(
          `${exampleName}.${propertyName}: no example found with id "${fkValue}" for resource "${resource}"`
        );
        record[expandedFieldName] = fkValue; // best effort: preserve raw UUID
        continue;
      }

      if (fields && Array.isArray(fields)) {
        record[expandedFieldName] = buildExampleSubset(
          relatedRecord, fields, examplesIndex, `${exampleName}.${expandedFieldName}`, warnings
        );
      } else {
        // No fields specified — use full related record, but also apply expand
        // renames to it so its own FK fields are expanded (matching schema
        // behavior where all annotations are resolved in the same pass).
        // Guard against cycles: if this record id is already being expanded
        // in the current chain, truncate to { id } to break recursion. This
        // protects against mutual forward refs (A → B and B → A) where the
        // schema-level direction gate cannot help.
        if (seen.has(fkValue)) {
          warnings.push(
            `${exampleName}.${propertyName}: cycle detected — "${fkValue}" already in expansion chain; truncating to { id: "${fkValue}" }.`
          );
          record[expandedFieldName] = { id: fkValue };
          continue;
        }
        const nextSeen = new Set(seen);
        nextSeen.add(fkValue);
        const wrapped = { _: { ...relatedRecord } };
        const { result: expanded, warnings: nestedWarnings } = resolveExampleRelationships(
          wrapped, expandRenames, examplesIndex, [], nextSeen
        );
        record[expandedFieldName] = expanded._;
        warnings.push(...nestedWarnings);
      }
    }

    // links-only: add a links object with URI values
    const linksToAdd = {};
    for (const { propertyName, linkName, basePath } of linksData) {
      if (!(propertyName in record)) continue;
      const fkValue = record[propertyName];
      if (fkValue) {
        linksToAdd[linkName] = `${basePath}/${fkValue}`;
      }
    }
    if (Object.keys(linksToAdd).length > 0) {
      record.links = record.links
        ? { ...record.links, ...linksToAdd }
        : linksToAdd;
    }
  }

  return { result, warnings };
}

export {
  resolveExternalDefRef,
  discoverRelationships,
  buildSchemaIndex,
  deriveLinkName,
  resolveRelationships,
  buildExamplesIndex,
  resolveExampleRelationships,
  findPathsForSchema,
  isBackReference,
  summarizeResolverDecisions
};
