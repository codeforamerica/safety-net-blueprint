/**
 * Composition Assembler
 *
 * Assembles composite view responses from composition config at request time.
 * Supports sectionView compositeType: section index + per-section panel responses.
 *
 * For each section panel request:
 *  1. Bind resolution   — fetch the section's primary resource filtered by the bind field
 *  2. Filter evaluation — apply optional inline filter expression to the result set
 *  3. Field selection   — project a subset of fields when `fields:` is declared
 *  4. Include nodes     — fetch each included resource with its own bind + filter,
 *                         then its own includes for each record it finds, and
 *                         promote its fields to the parent when it flattens
 *  5. Panel nodes       — add the shared panel includes (verifications, notes, etc.)
 *
 * Filter expressions use the same CEL syntax as state machine conditions.
 */

import { evaluateCEL } from '@codeforamerica/blueprint-core/cel';
import { storageName, extractPrimaryParam, resolveDotPath, toKebabCase } from './collection-utils.js';
import { filterItems, paginateItems, sortItems } from './search-engine.js';

// ---------------------------------------------------------------------------
// Parent link registry
// ---------------------------------------------------------------------------

/**
 * Register a composition as a link on its parent resource's GET by ID response.
 *
 * Kept in the mock's `parentLinks` (instance.js), filled at startup by
 * registerCompositionRoutes when a composition declares parentLink: true: the
 * parent resource's OpenAPI item path (e.g. /applications/{applicationId}) to
 * a map of compositionName → { href }. The get-handler consults it at request
 * time to inject _links into the parent resource response, so it sees links
 * registered after it was created.
 *
 * @param {object} instance - The mock (instance.js)
 * @param {string} parentPath - OpenAPI path of parent GET by ID (e.g. /applications/{applicationId})
 * @param {string} compositionName - Composition key (e.g. "reviewContext")
 * @param {string} compositionEndpointPath - OpenAPI path of the composition endpoint
 */
export function registerParentLink(instance, parentPath, compositionName, compositionEndpointPath) {
  const { parentLinks } = instance;
  if (!parentLinks.has(parentPath)) {
    parentLinks.set(parentPath, {});
  }
  parentLinks.get(parentPath)[compositionName] = { href: compositionEndpointPath };
}

// ---------------------------------------------------------------------------
// Composition CEL helpers
// ---------------------------------------------------------------------------

// $present(v) — true if value is non-null, non-undefined, non-empty string.
// Injected into every filter and derive expression context for compositions.
/**
 * Whether a record passes a composition `filter:`, a CEL expression that
 * reads the record as `item` and the section it fills as `section`
 * (`item.category == section.name`). One that does not evaluate — reading a
 * field the record doesn't have, which a filter tests for with has() — does
 * not pass.
 */
function passesFilter(filter, item, context) {
  try {
    return evaluateCEL(filter, { item, section: { name: context.sectionName } }) === true;
  } catch {
    return false;
  }
}

/**
 * Build a _links.self URL for a resource item.
 *
 * Substitutes known path params from `params` into the item path pattern, then
 * replaces the last remaining {param} placeholder with the item's own ID.
 *
 * @param {string} resourceItemPath - OpenAPI path pattern for the resource item endpoint
 * @param {string} serverBasePath - Server base path (e.g. "/intake")
 * @param {Object} params - Express req.params (path parameter values)
 * @param {string} itemId - The item's own ID
 * @returns {string} Fully resolved URL
 */
function buildSelfLink(resourceItemPath, serverBasePath, params, itemId) {
  let url = `${serverBasePath}${resourceItemPath}`;
  for (const [param, value] of Object.entries(params)) {
    url = url.replace(`{${param}}`, String(value));
  }
  // Last remaining placeholder is the item's own ID
  url = url.replace(/\{[^}]+\}$/, String(itemId ?? ''));
  return url;
}

// ---------------------------------------------------------------------------
// Resource fetch helpers
// ---------------------------------------------------------------------------

/**
 * The field values a node's `bind` joins on, as a store filter: `{}` for a
 * node with no bind, and null when a field has no value to join on, so the
 * node finds nothing rather than every record.
 *
 * Each field named (one, or several for a compound bind) takes, in order: the
 * parent record's field of the same name, which the two share (an include of
 * a member binding `applicationId` reads the member's); the endpoint's path
 * parameter of the same name; or the parent record's id, which is what a
 * child usually holds (`memberId` on an include under members). An include
 * directly under the root has the root record as its parent; a section, and
 * a sectionView's panel includes, have none, so they bind to path parameters.
 *
 * @param {string|string[]|undefined} bind
 * @param {Object|null} parent - The record the node is included in
 * @param {Object} params - The endpoint's path parameters
 * @returns {Object|null}
 */
export function bindFilter(bind, parent, params = {}) {
  if (!bind) return {};
  const filter = {};
  for (const field of [].concat(bind)) {
    const value = parent?.[field] ?? params[field] ?? parent?.id;
    if (value === undefined || value === null) return null;
    filter[field] = value;
  }
  return filter;
}

/**
 * The records a composition node finds: those its bind joins to the parent,
 * that pass its filter. Whole, not yet projected, so a nested include can
 * bind to any of their fields.
 *
 * @param {Object} node - Composition node ({ resource, bind, filter })
 * @param {Object|null} parent - The record the node is included in, if any
 * @param {Object} params - The endpoint's path parameters
 * @param {Object} context - Evaluation context ({ sectionName })
 * @returns {Object[]}
 */
function fetchNodeRecords(node, parent, params, context, resourceCollectionNameMap, store) {
  const filterObj = bindFilter(node.bind, parent, params);
  if (!filterObj) return [];
  const collectionName = resourceCollectionNameMap?.get(node.resource) ?? node.resource;
  const { items } = store.findAll(collectionName, filterObj, { limit: null });
  return node.filter ? items.filter(item => passesFilter(node.filter, item, context)) : items;
}

/**
 * Fetch records for a section, bound to the endpoint's path parameters.
 *
 * @param {Object} node - Section ({ resource, bind, filter, fields, missing })
 * @param {Object} params - The endpoint's path parameters
 * @param {Object} context - Evaluation context ({ sectionName })
 * @returns {Array|Object} Items array, or an empty object (missing: empty)
 */
function fetchNodeItems(node, params, context, resourceCollectionNameMap, store) {
  const filtered = fetchNodeRecords(node, null, params, context, resourceCollectionNameMap, store);
  const projected = node.fields ? filtered.map(item => projectFields(item, node.fields)) : filtered;
  if (projected.length === 0 && node.missing === 'empty') {
    return {};
  }
  return projected;
}

/**
 * Add a map of includes to `target`, each under its key, or, for one that
 * flattens, its fields put directly on `target`.
 *
 * Each include finds its records (fetchNodeRecords), and for each one adds
 * `_links.self` when it asks for links, its own includes, bound to that
 * record, and then its `fields`. A flattened include gives `target` the
 * fields of the first record it finds, or of the singleton object; `target`'s
 * own fields win where the names are the same, so a flattened record's `id`
 * doesn't replace its parent's. One that finds nothing adds nothing. An
 * include of a singleton resource (`singletonResources`, by schema name)
 * gives its one record, or null, or `{}` with `missing: empty`.
 *
 * @param {Object} target - The response object the includes go on
 * @param {Object} includeMap - The node's `include:`
 * @param {Object|null} parent - The whole record `target` was made from, if any
 * @param {Object} params - The endpoint's path parameters
 * @param {Object} context - Evaluation context ({ sectionName })
 * @param {Object} opts - { resourceItemPathMap, resourceCollectionNameMap, singletonResources, serverBasePath, store, skip }
 */
function addIncludes(target, includeMap, parent, params, context, opts) {
  const { resourceItemPathMap = null, resourceCollectionNameMap = null, singletonResources = new Set(), serverBasePath = '', store, skip = new Set() } = opts;
  for (const [key, node] of Object.entries(includeMap ?? {})) {
    if (skip.has(key)) continue;
    const records = fetchNodeRecords(node, parent, params, context, resourceCollectionNameMap, store);

    const collectionName = resourceCollectionNameMap?.get(node.resource) ?? node.resource;
    const itemPath = node.links && resourceItemPathMap ? resourceItemPathMap.get(collectionName) : null;
    // The values bound on fill the item path's parent parameters, which a
    // nested resource's path names and the endpoint's may not.
    const linkParams = { ...params, ...bindFilter(node.bind, parent, params) };

    const shaped = records.map((record) => {
      const out = node.fields ? projectFields(record, node.fields) : { ...record };
      if (node.include) addIncludes(out, node.include, record, params, context, { ...opts, skip: new Set() });
      if (itemPath) out._links = { self: buildSelfLink(itemPath, serverBasePath, linkParams, record.id) };
      return out;
    });
    // A singleton resource, one per parent, gives its one record, or null
    // when there isn't one; a collection gives a list.
    const empty = node.missing === 'empty' ? {} : null;
    const value = singletonResources.has(node.resource)
      ? shaped[0] ?? empty
      : shaped.length === 0 && empty ? empty : shaped;

    if (node.flatten) {
      const first = Array.isArray(value) ? value[0] : value;
      for (const [field, fieldValue] of Object.entries(first ?? {})) {
        if (!(field in target)) target[field] = fieldValue;
      }
    } else {
      target[key] = value;
    }
  }
}

/**
 * Project a subset of fields from a record.
 *
 * @param {Object} record
 * @param {string[]} fields - Field names to include
 * @returns {Object}
 */
function projectFields(record, fields) {
  const out = {};
  for (const entry of fields) {
    // `source as alias` projects the source field under another name, so a
    // composition can translate the data model into what a consumer reads.
    const [field, alias] = String(entry).split(/\s+as\s+/);
    // `*` selects every field of the record.
    if (field === '*' && !alias) {
      Object.assign(out, record);
      continue;
    }
    if (alias) {
      const value = field.includes('.') ? resolveDotPath(record, field) : record[field];
      if (value !== undefined && value !== null) out[alias] = value;
      continue;
    }
    if (field.includes('.')) {
      // Dot-notation: resolve the value and set it at the top-level key (first segment).
      // e.g. "person.firstName" → out.person = { firstName: <value> }
      const dot = field.indexOf('.');
      const topKey = field.slice(0, dot);
      const subPath = field.slice(dot + 1);
      const value = resolveDotPath(record, field);
      if (value !== null) {
        if (!Object.prototype.hasOwnProperty.call(out, topKey)) out[topKey] = {};
        // Set nested value at subPath within out[topKey]
        const subParts = subPath.split('.');
        let target = out[topKey];
        for (let i = 0; i < subParts.length - 1; i++) {
          if (!Object.prototype.hasOwnProperty.call(target, subParts[i])) target[subParts[i]] = {};
          target = target[subParts[i]];
        }
        target[subParts[subParts.length - 1]] = value;
      }
    } else if (Object.prototype.hasOwnProperty.call(record, field)) {
      out[field] = record[field];
    }
  }
  return out;
}

/**
 * Strip framework-managed fields from a state record, returning only the
 * client-visible fields. Used when embedding state into panel and index responses.
 *
 * @param {Object|null} record - State record from the DB (or null)
 * @param {string} bindParam - The bind parameter name (e.g. 'applicationId')
 * @returns {Object} Record with id, createdAt, updatedAt, bindParam, section, itemId removed
 */
function stripFrameworkFields(record, bindParam) {
  if (!record) return null;
  const { id: _1, createdAt: _2, updatedAt: _3, section: _4, itemId: _5, [bindParam]: _6, ...fields } = record;
  return fields;
}

/**
 * Put a state record's fields on `target`: under the state's name, or, when
 * the state flattens, directly on `target`, whose own fields win where the
 * names are the same. With no record yet, the schema's defaults.
 *
 * @param {Object} target
 * @param {Object} stateConfig - composition.state
 * @param {{ camelKey: string }} stateInfo - From deriveStateResource
 * @param {Object|null} fields - The record's client-visible fields
 * @param {Object} stateDefaults
 * @returns {Object} target
 */
function embedState(target, stateConfig, stateInfo, fields, stateDefaults) {
  const value = (fields && Object.keys(fields).length > 0) ? fields : { ...stateDefaults };
  if (!stateConfig?.flatten) {
    target[stateInfo.camelKey] = value;
    return target;
  }
  for (const [field, fieldValue] of Object.entries(value)) {
    if (!(field in target)) target[field] = fieldValue;
  }
  return target;
}

// ---------------------------------------------------------------------------
// Section index assembly
// ---------------------------------------------------------------------------

/**
 * Assemble the section index response for a sectionView composition.
 *
 * For each section, includes a link to its panel endpoint. When the section
 * declares an index: config, also fetches summary data using that config's filter
 * and field projection, and evaluates derive: expressions against it.
 *
 * The sections are a list like any other: q= filters them and limit/offset
 * page them, and the response carries total, limit, offset and hasNext
 * beside them. It declares no sortable fields, so sort= is refused.
 *
 * @param {Object} composition - Composition definition from YAML
 * @param {Object} params - Express req.params (path params)
 * @param {string} basePath - Base URL path for this composition endpoint
 * @param {Object} stateDefaults - Default field values for the state resource
 * @param {Object} opts
 * @param {Object} [opts.queryParams={}] - Request query parameters (q, limit, offset, sort)
 * @param {Object} [opts.paginationDefaults={}] - Domain pagination defaults
 * @returns {Object} The index, or { error } for a sort it can't apply
 */
export function assembleSectionIndex(composition, params, basePath, stateDefaults = {}, { resourceItemPathMap = null, resourceCollectionNameMap = null, singletonResources = new Set(), serverBasePath = '', domain = null, queryParams = {}, paginationDefaults = {}, store } = {}) {
  const sectionDefs = composition.sections || {};

  // Build the concrete base path by substituting path params
  const resolvedBase = basePath.replace(/:(\w+)/g, (_, name) => params[name] ?? `:${name}`);

  // Resolve state resource info once for the whole index
  const stateInfo = composition.state ? deriveStateResource(composition.state, composition.endpoint?.path, domain) : null;
  const bindParam = stateInfo ? extractPrimaryParam(composition.endpoint?.path ?? '') : null;

  const sections = [];

  for (const [name, sectionDef] of Object.entries(sectionDefs)) {
    const entry = { name, href: `${resolvedBase}/${name}` };

    // Embed section-level state (itemId: null) on every section entry.
    // The index shows one state object per section; per-item state appears on the panel only.
    if (stateInfo && bindParam) {
      const bindValue = params[bindParam];
      const record = findStateRecord(stateInfo.collectionName, bindParam, bindValue, name, null, store);
      embedState(entry, composition.state, stateInfo, stripFrameworkFields(record, bindParam), stateDefaults);
    }

    const indexConfig = sectionDef.index;

    // Sections with no index config are link-only (plus state above)
    if (!indexConfig) {
      sections.push(entry);
      continue;
    }

    const context = { sectionName: name };

    // Fetch items using the index config's filter, without field projection yet
    // so that derive expressions can operate on the full record before projection.
    const fetchNode = {
      resource: sectionDef.resource,
      bind: sectionDef.bind,
      missing: sectionDef.missing,
      filter: indexConfig?.filter,
    };
    let items = fetchNodeItems(fetchNode, params, context, resourceCollectionNameMap, store);

    if (!Array.isArray(items)) {
      // Singleton (missing: empty) — expose as data, unaffected by view filter
      entry.data = items;
      sections.push(entry);
      continue;
    }

    // Project fields for display.
    // Index fields take precedence over view fields on the index endpoint.
    // Track original IDs before projection so _links.self can use them even
    // when `id` is not included in index.fields.
    const itemIds = items.map(item => item.id);
    let finalItems = indexConfig?.fields
      ? items.map(item => projectFields(item, indexConfig.fields))
      : items;

    // Add _links.self after projection (so links are not stripped by field selection).
    if (sectionDef.links && resourceItemPathMap) {
      const sectionCollectionName = resourceCollectionNameMap?.get(sectionDef.resource) ?? sectionDef.resource;
      const itemPath = resourceItemPathMap.get(sectionCollectionName);
      if (itemPath) {
        finalItems = finalItems.map((item, idx) => ({
          ...item,
          _links: { self: buildSelfLink(itemPath, serverBasePath, params, itemIds[idx]) },
        }));
      }
    }

    // Embed per-item state on index items (after projection so state is never stripped by field selection).
    if (stateInfo && bindParam) {
      const bindValue = params[bindParam];
      finalItems = finalItems.map((item, idx) => {
        const record = findStateRecord(stateInfo.collectionName, bindParam, bindValue, name, itemIds[idx] ?? null, store);
        return embedState({ ...item }, composition.state, stateInfo, stripFrameworkFields(record, bindParam), stateDefaults);
      });
    }

    entry.items = finalItems;

    sections.push(entry);
  }

  // Project root resource fields into the index response if the composition
  // declares a top-level fields: list (e.g. fields: [programs, status]).
  // Fetches the parent resource record and merges the projected fields into
  // the response alongside sections.
  let rootFields = {};
  if (composition.fields && composition.resource) {
    const primaryParam = extractPrimaryParam(composition.endpoint?.path ?? '');
    if (primaryParam && params[primaryParam]) {
      const rootCollectionName = resourceCollectionNameMap?.get(composition.resource) ?? composition.resource;
      const { items: parentItems } = store.findAll(
        rootCollectionName,
        { id: params[primaryParam] },
        { limit: 1 }
      );
      if (parentItems.length > 0) {
        rootFields = projectFields(parentItems[0], composition.fields);
      }
    }
  }

  // Process root-level include nodes (e.g. members on a sectionView index).
  const rootInclude = {};
  if (composition.include) {
    addIncludes(rootInclude, composition.include, null, params, {}, { resourceItemPathMap, resourceCollectionNameMap, singletonResources, serverBasePath, store });
  }

  // The sections are the index's list: filter, sort and page them as a
  // panel does its items, on the assembled entries, so a caller can filter
  // on embedded state such as reviewProgress.status.
  const filtered = filterItems(sections, queryParams);
  const sortResult = sortItems(filtered, queryParams, undefined);
  if (sortResult.error) return { error: sortResult.error };
  const paginated = paginateItems(sortResult.items, queryParams, paginationDefaults);

  return {
    ...rootFields,
    sections: paginated.items,
    total: paginated.total,
    limit: paginated.limit,
    offset: paginated.offset,
    hasNext: paginated.hasNext,
    ...(Object.keys(rootInclude).length > 0 ? { include: rootInclude } : {}),
  };
}

// ---------------------------------------------------------------------------
// Plain composition assembly
// ---------------------------------------------------------------------------

/**
 * Assemble a plain (non-sectionView) composition response.
 *
 * Fetches the root resource by its own ID (derived from the primary path parameter),
 * applies optional field projection and include nodes, and returns the assembled record.
 *
 * @param {Object} composition - Composition definition (compositeType absent or not 'sectionView')
 * @param {Object} params - Express req.params
 * @param {Object} opts
 * @returns {Object|null} Assembled record, or null if root resource not found
 */
export function assemblePlainComposition(composition, params, { resourceItemPathMap = null, resourceCollectionNameMap = null, singletonResources = new Set(), serverBasePath = '', store } = {}) {
  const primaryParam = extractPrimaryParam(composition.endpoint?.path ?? '');
  const rootId = primaryParam ? params[primaryParam] : null;
  const rootCollectionName = resourceCollectionNameMap?.get(composition.resource) ?? composition.resource;
  const rootRecord = rootId ? store.findById(rootCollectionName, rootId) : null;
  if (!rootRecord) return null;

  const record = composition.fields ? projectFields(rootRecord, composition.fields) : { ...rootRecord };

  if (composition.include) {
    addIncludes(record, composition.include, rootRecord, params, { sectionName: null }, { resourceItemPathMap, resourceCollectionNameMap, singletonResources, serverBasePath, store });
  }

  if (composition.links && resourceItemPathMap) {
    const itemPath = resourceItemPathMap.get(rootCollectionName);
    if (itemPath) {
      record._links = { self: buildSelfLink(itemPath, serverBasePath, params, record.id) };
    }
  }

  return record;
}

// ---------------------------------------------------------------------------
// Panel assembly
// ---------------------------------------------------------------------------

/**
 * Assemble a section panel response for a sectionView composition.
 *
 * For list sections (items array), applies q= filtering and limit/offset pagination
 * from queryParams and returns the standard paginated response shape:
 *   { section, items, total, limit, offset, hasNext, include? }
 *
 * For singleton sections (missing: empty → data object), query params are ignored
 * and no pagination fields are added.
 *
 * @param {Object} composition - Composition definition from YAML
 * @param {string} sectionName - Name of the section being requested
 * @param {Object} params - Express req.params (path params)
 * @param {Object} stateDefaults - Default field values for the state resource (keyed by field name)
 * @param {Object} opts
 * @param {Object} [opts.queryParams={}] - Request query parameters (q, limit, offset, etc.)
 * @param {Object} [opts.paginationDefaults={}] - Domain pagination defaults
 * @returns {Object|null} Panel response, or null if section not found
 */
export function assembleSectionPanel(composition, sectionName, params, stateDefaults = {}, { resourceItemPathMap = null, resourceCollectionNameMap = null, singletonResources = new Set(), serverBasePath = '', domain = null, queryParams = {}, paginationDefaults = {}, store } = {}) {
  const sections = composition.sections || {};
  const sectionDef = sections[sectionName];
  if (!sectionDef) return null;

  const context = { sectionName };

  // Fetch primary section resource using the section's base filter
  let items = fetchNodeItems(sectionDef, params, context, resourceCollectionNameMap, store);

  // Section-level includes, then the panel-level ones shared across all
  // sections. A panel include may share a key with a section include — the
  // section's wins.
  const include = {};
  const includeOpts = { resourceItemPathMap, resourceCollectionNameMap, singletonResources, serverBasePath, store };
  addIncludes(include, sectionDef.include, null, params, context, includeOpts);
  addIncludes(include, composition.panel?.include, null, params, context, { ...includeOpts, skip: new Set(Object.keys(sectionDef.include ?? {})) });

  // Resolve state resource info once — used for both section-level and per-item embedding.
  const stateInfo = composition.state
    ? deriveStateResource(composition.state, composition.endpoint?.path, domain)
    : null;
  const bindParam = stateInfo ? extractPrimaryParam(composition.endpoint?.path ?? '') : null;

  const response = { section: sectionName };

  // Embed section-level state (itemId: null) at the panel root.
  // Present for both list and singleton sections.
  if (stateInfo && bindParam) {
    const bindValue = params[bindParam];
    const record = findStateRecord(stateInfo.collectionName, bindParam, bindValue, sectionName, null, store);
    embedState(response, composition.state, stateInfo, stripFrameworkFields(record, bindParam), stateDefaults);
  }

  // items may be an array (normal) or empty object (missing: empty)
  if (Array.isArray(items)) {
    // Embed per-item state for collection-backed (member-scoped) sections.
    if (stateInfo && bindParam) {
      const bindValue = params[bindParam];
      for (const item of items) {
        const record = findStateRecord(stateInfo.collectionName, bindParam, bindValue, sectionName, item.id ?? null, store);
        embedState(item, composition.state, stateInfo, stripFrameworkFields(record, bindParam), stateDefaults);
      }
    }

    const itemIds = items.map(item => item.id);
    let finalItems = items;

    // Add _links.self after state embedding (so links are never stripped by field selection).
    if (sectionDef.links && resourceItemPathMap) {
      const sectionCollectionName = resourceCollectionNameMap?.get(sectionDef.resource) ?? sectionDef.resource;
      const itemPath = resourceItemPathMap.get(sectionCollectionName);
      if (itemPath) {
        finalItems = finalItems.map((item, idx) => ({
          ...item,
          _links: { self: buildSelfLink(itemPath, serverBasePath, params, itemIds[idx]) },
        }));
      }
    }

    // Apply filtering, sorting, and pagination on the fully assembled set
    // (after state embedding and links) so callers can filter/sort on
    // embedded fields like reviewProgress.status.
    const filtered = filterItems(finalItems, queryParams);
    const sortResult = sortItems(filtered, queryParams, sectionDef.sortable);
    if (sortResult.error) return { error: sortResult.error };
    const paginated = paginateItems(sortResult.items, queryParams, paginationDefaults);

    response.items = paginated.items;
    response.total = paginated.total;
    response.limit = paginated.limit;
    response.offset = paginated.offset;
    response.hasNext = paginated.hasNext;
  } else {
    // Singleton section (missing: empty) — query params are not applicable.
    response.data = items;
  }

  if (Object.keys(include).length > 0) {
    response.include = include;
  }

  return response;
}

// ---------------------------------------------------------------------------
// Composition state helpers
// ---------------------------------------------------------------------------

/**
 * Derive state resource metadata from a composition state config block.
 *
 * Extracts the $defs key from the $ref, converts to camelCase (response key)
 * and kebab-case (URL path segment). The records are kept under the domain
 * and the path the state resource is served at (storageName), as every
 * collection is: `intake/applications/review-progress`.
 *
 * @param {Object} stateConfig - composition.state
 * @param {string} [endpointPath] - OpenAPI-style composition endpoint path (e.g. /applications/{applicationId}/review)
 * @param {string|null} [domain] - The domain the composition's API declares (e.g. intake)
 * @returns {{ defsKey: string, pathSegment: string, collectionName: string, camelKey: string } | null}
 */
export function deriveStateResource(stateConfig, endpointPath, domain = null) {
  const defsKey = stateConfig?.schema?.name;
  if (!defsKey) return null;
  const pathSegment = toKebabCase(defsKey);
  const camelKey = defsKey.charAt(0).toLowerCase() + defsKey.slice(1);
  // Build the path the state resource will be served at and derive the collection name from it
  const parentBase = (endpointPath || '').replace(/\/[^/]+$/, '');
  const stateResourcePath = parentBase ? `${parentBase}/${pathSegment}` : pathSegment;
  const collectionName = endpointPath
    ? storageName(domain, stateResourcePath)
    : pathSegment;
  return { defsKey, pathSegment, collectionName, camelKey };
}

/**
 * Look up a single state record by section + optional itemId.
 *
 * @param {string} collectionName - Derived from state resource (e.g. 'review-progress')
 * @param {string} bindParam - The binding path param name (e.g. 'applicationId')
 * @param {string} bindValue - The binding path param value
 * @param {string} section - Section name
 * @param {string|null} itemId - Item ID for collection-backed sections; null for singletons
 * @returns {Object|null}
 */
export function findStateRecord(collectionName, bindParam, bindValue, section, itemId = null, store) {
  const filters = { [bindParam]: bindValue, section };
  if (itemId !== null) {
    filters.itemId = itemId;
    const { items } = store.findAll(collectionName, filters, { limit: 1 });
    return items[0] ?? null;
  }
  // Section-level lookup (itemId: null): findAll skips null filter values so it
  // would match per-item records too. Fetch all section records and find the one
  // without an itemId explicitly.
  const { items } = store.findAll(collectionName, filters, { limit: null });
  return items.find(r => r.itemId === undefined || r.itemId === null) ?? null;
}

/**
 * List state records for a section. Returns the standard paginated result shape.
 *
 * @param {string} collectionName
 * @param {string} bindParam
 * @param {string} bindValue
 * @param {string} section
 * @param {Object} pagination - { limit, offset }
 * @returns {{ items: Object[], total: number, limit: number, offset: number, hasNext: boolean }}
 */
export function listStateRecords(collectionName, bindParam, bindValue, section, pagination = {}, store) {
  const limit = pagination.limit ?? 25;
  const offset = pagination.offset ?? 0;
  const { items, total } = store.findAll(collectionName, { [bindParam]: bindValue, section }, { limit, offset });
  return { items, total, limit, offset, hasNext: offset + items.length < total };
}

/**
 * Create or update a state record. Looks up existing record first; creates if absent.
 *
 * @param {string} collectionName
 * @param {string} bindParam
 * @param {string} bindValue
 * @param {string} section
 * @param {string|null} itemId
 * @param {Object} updates - Client-supplied fields
 * @returns {Object} The full updated (or newly created) record
 */
export function upsertStateRecord(collectionName, bindParam, bindValue, section, itemId, updates, store) {
  const filters = { [bindParam]: bindValue, section, itemId: itemId ?? null };
  const { items } = store.findAll(collectionName, filters, { limit: 1 });

  if (items[0]) {
    return store.update(collectionName, items[0].id, updates);
  }

  return store.create(collectionName, {
    [bindParam]: bindValue,
    section,
    itemId: itemId ?? null,
    ...updates,
  });
}

/**
 * Convert OpenAPI path format to Express path format.
 *
 * @param {string} path - e.g. /applications/{applicationId}/review
 * @returns {string} - e.g. /applications/:applicationId/review
 */
export function toExpressPath(path) {
  return path.replace(/\{([^}]+)\}/g, ':$1');
}
