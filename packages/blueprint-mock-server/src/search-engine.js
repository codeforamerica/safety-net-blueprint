/**
 * Search and filter engine for building dynamic SQL queries
 * Supports searching across JSON fields in SQLite
 *
 * Supports the `q` parameter with Elasticsearch/GitHub-style search syntax:
 *   q=term                      # Full-text search
 *   q=field:value               # Exact match
 *   q=field:>value              # Greater than
 *   q=field:>=value             # Greater than or equal
 *   q=field:<value              # Less than
 *   q=field:<=value             # Less than or equal
 *   q=field:val1,val2           # Match any (OR)
 *   q=-field:value              # Exclude/negate
 *   q=field:*                   # Field exists
 *   q=term1 term2               # Multiple conditions (AND)
 *   q=field.nested:value        # Nested field (dot notation)
 */

import { parseQueryString, tokensToSqlConditions, tokensToJsFilter, getNestedValue, collectStringValues } from './query-parser.js';
import { sqlHandleFor } from './stores/sql-capability.js';
import { parseSortString, buildOrderByClause } from './sort-parser.js';

/**
 * Build search conditions for SQLite JSON queries
 * @param {Object} queryParams - Request query parameters
 * @param {Array} searchableFields - List of fields that support search
 * @returns {Object} {whereClauses: Array, params: Array}
 */
export const PAGINATION_DEFAULTS = { limitDefault: 25, limitMax: 100, offsetDefault: 0 };

// State records are internal (not user-facing paginated lists), so a higher cap is used.
export const STATE_RECORDS_LIMIT_MAX = 1000;

/**
 * The event log's time bounds (platform-events-openapi.yaml listEvents), each
 * to the comparison it makes with an event's `time`. Only where the operation
 * declares the parameter: with no declaration, as a composition section
 * filters, `start` is a field like any other.
 */
const TIME_BOUNDS = { start: '>=', end: '<=' };

export function buildSearchConditions(queryParams = {}, searchableFields = []) {
  const whereClauses = [];
  const params = [];

  // Ensure queryParams is an object
  if (!queryParams || typeof queryParams !== 'object') {
    return { whereClauses, params };
  }

  // Handle the `q` parameter with search syntax
  if (queryParams.q) {
    const tokens = parseQueryString(queryParams.q);
    const { whereClauses: qClauses, params: qParams } = tokensToSqlConditions(tokens, searchableFields);
    whereClauses.push(...qClauses);
    params.push(...qParams);
  }

  // Handle legacy 'search' parameter — searches all string values at any depth
  if (queryParams.search) {
    whereClauses.push(
      `EXISTS (SELECT 1 FROM json_tree(data) WHERE type = 'text' AND LOWER(value) LIKE LOWER(?))`
    );
    params.push(`%${queryParams.search}%`);
  }

  // start and end bound an event's time, at or after and at or before
  // (packages/blueprint-core/docs/conventions/events.md): ISO 8601 timestamps
  // in UTC compare as strings. Applied with or without `q`: they are a window,
  // not a field filter `q` stands in for, so a search narrows the window
  // rather than replacing it.
  for (const [key, comparison] of Object.entries(TIME_BOUNDS)) {
    const value = queryParams[key];
    if (!searchableFields.includes(key) || value === undefined || value === null || value === '') continue;
    whereClauses.push(`json_extract(data, '$.time') ${comparison} ?`);
    params.push(String(value));
  }

  // Handle specific field filters (exact match) - legacy support
  // Skip if using `q` parameter to avoid double-filtering
  if (!queryParams.q) {
    for (const [key, value] of Object.entries(queryParams)) {
      // Skip special parameters
      // Reserved query parameters — handled elsewhere, not field filters.
      // `sort` is consumed by resolveOrderByClause; treating it as a
      // field filter would emit `WHERE json_extract(data, '$.sort') = ?`
      // and return zero rows.
      if (['search', 'q', 'limit', 'offset', 'page', 'sort'].includes(key)) {
        continue;
      }

      // Only allow fields declared as searchable to prevent arbitrary JSON path injection.
      if (searchableFields.length > 0 && !searchableFields.includes(key)) {
        continue;
      }

      // traceid matches against the trace-id segment of the W3C traceparent field
      // traceparent format: 00-{trace-id}-{parent-id}-{flags}
      if (key === 'traceid') {
        if (value !== undefined && value !== null && value !== '') {
          whereClauses.push(`json_extract(data, '$.traceparent') LIKE ?`);
          params.push(`%-${value}-%`);
        }
        continue;
      }

      // Applied above, with or without `q`.
      if (TIME_BOUNDS[key] && searchableFields.includes(key)) continue;

      // Handle array parameters (e.g., programs[])
      if (Array.isArray(value)) {
        // For array fields, check if the JSON array contains the value
        const arrayClauses = value.map(() =>
          `EXISTS (
            SELECT 1 FROM json_each(json_extract(data, '$.${key}'))
            WHERE value = ?
          )`
        );
        whereClauses.push(`(${arrayClauses.join(' OR ')})`);
        params.push(...value);
      } else if (value !== undefined && value !== null && value !== '') {
        // Exact match for single values
        whereClauses.push(`json_extract(data, '$.${key}') = ?`);
        params.push(value);
      }
    }
  }

  return { whereClauses, params };
}

/**
 * Build complete WHERE clause from conditions
 * @param {Array} whereClauses - Array of WHERE clause strings
 * @returns {string} Complete WHERE clause or empty string
 */
export function buildWhereClause(whereClauses) {
  if (whereClauses.length === 0) {
    return '';
  }
  return `WHERE ${whereClauses.join(' AND ')}`;
}

/**
 * Parse pagination parameters
 * @param {Object} queryParams - Request query parameters
 * @param {Object} defaults - Default pagination values
 * @returns {Object} {limit: number, offset: number}
 */
export function parsePagination(queryParams = {}, defaults = {}) {
  const defaultLimit = defaults.limitDefault ?? PAGINATION_DEFAULTS.limitDefault;
  const defaultOffset = defaults.offsetDefault ?? PAGINATION_DEFAULTS.offsetDefault;
  const maxLimit = defaults.limitMax ?? PAGINATION_DEFAULTS.limitMax;

  let limit = parseInt(queryParams.limit) || defaultLimit;
  let offset = parseInt(queryParams.offset) || defaultOffset;
  limit = Math.max(1, Math.min(limit, maxLimit));
  offset = Math.max(0, offset);
  
  return { limit, offset };
}

/**
 * Resolve the effective ORDER BY clause from sortConfig + the client's
 * ?sort= parameter. Returns:
 *   { orderBy: string } on success — orderBy may be a full "ORDER BY ..."
 *     fragment or the legacy fallback when no sortConfig is declared
 *   { error: { code, message, field? } } on parser failure — caller turns
 *     this into a 400 response with the documented error codes
 *
 * If sortConfig is undefined (endpoint did not declare x-sortable), any
 * client-supplied ?sort= is rejected with INVALID_SORT_FIELD; an absent
 * ?sort= falls through to the legacy default (createdAt DESC) for backward
 * compatibility with endpoints that have not yet migrated.
 */
function resolveOrderByClause(queryParams, sortConfig) {
  const hasClientSort = typeof queryParams.sort === 'string' && queryParams.sort.trim().length > 0;

  if (!sortConfig) {
    if (hasClientSort) {
      return {
        error: {
          code: 'INVALID_SORT_FIELD',
          message: 'this endpoint does not support the sort parameter'
        }
      };
    }
    // Legacy fallback for endpoints that haven't declared x-sortable yet.
    return {
      orderBy: `ORDER BY COALESCE(json_extract(data, '$.createdAt'), '1970-01-01T00:00:00Z') DESC`
    };
  }

  // Parse the effective sort expression. ?sort= wins; otherwise use the
  // endpoint's declared default. Both flow through parseSortString so the
  // default's validity is asserted at runtime too (not just at lint time).
  const expression = hasClientSort ? queryParams.sort : sortConfig.default;
  const parsed = parseSortString(expression, sortConfig);
  if (!parsed.ok) {
    return { error: { code: parsed.code, message: parsed.message, field: parsed.field } };
  }
  return { orderBy: buildOrderByClause(parsed.fields, sortConfig) };
}

// ---------------------------------------------------------------------------
// JS-native collection utilities
// ---------------------------------------------------------------------------

// Params consumed by pagination/sort — not field filters.
const RESERVED_PARAMS = new Set(['q', 'search', 'limit', 'offset', 'page', 'sort']);

/**
 * Filter an array of assembled items using query params.
 * Mirrors the field-filter semantics of buildSearchConditions but operates on
 * JS objects rather than SQL — correct for assembled composition results where
 * fields may come from projection, state embedding, or multiple resources.
 *
 * q= is evaluated via tokensToJsFilter (full q-syntax support).
 * Plain field=value params are applied as exact-match filters when q= is absent.
 * If a field does not exist on an item, that condition is ignored for that item.
 *
 * @param {Object[]} items
 * @param {Object} queryParams
 * @returns {Object[]}
 */
export function filterItems(items, queryParams = {}, searchableFields = []) {
  if (!items || items.length === 0) return items;

  let result = items;

  // q= complex syntax
  if (queryParams.q) {
    const tokens = parseQueryString(queryParams.q);
    const predicate = tokensToJsFilter(tokens);
    result = result.filter(predicate);
  }

  // legacy search= full-text substring across all string values.
  //
  // Walks string values rather than stringifying the record. JSON.stringify
  // includes field *names* and numbers, so `search=status` matched every record
  // that merely had a status field, and `search=42` matched a numeric amount —
  // neither of which the SQL path returns, since it scans json_tree for
  // type = 'text' only. collectStringValues is the same helper the q= full-text
  // tokens already use, which is why those were right and this was not.
  if (queryParams.search) {
    const needle = String(queryParams.search).toLowerCase();
    result = result.filter(item =>
      collectStringValues(item).some(s => s.toLowerCase().includes(needle))
    );
  }

  // start and end bound an event's time, with or without q=, as
  // buildSearchConditions does.
  for (const [key, comparison] of Object.entries(TIME_BOUNDS)) {
    const value = queryParams[key];
    if (!searchableFields.includes(key) || value === undefined || value === null || value === '') continue;
    result = result.filter(item => {
      const time = getNestedValue(item, 'time');
      if (time === undefined) return false;
      return comparison === '>=' ? String(time) >= String(value) : String(time) <= String(value);
    });
  }

  // Simple field=value params — exact match, only when q= is absent.
  // Mirrors buildSearchConditions semantics exactly:
  //   - traceid maps to traceparent LIKE %-{value}-%
  //   - array field values: check if the stored array contains the query value
  //   - absent field: exclude (matches SQL NULL != value → false)
  if (!queryParams.q) {
    for (const [key, value] of Object.entries(queryParams)) {
      if (RESERVED_PARAMS.has(key) || value === undefined || value === null || value === '') continue;

      // Skip fields the caller did not declare filterable, exactly as
      // buildSearchConditions does — otherwise a list endpoint served from a
      // store without SQL would filter on fields the SQL path ignores, and the
      // same request would answer differently depending on the store.
      //
      // An empty list means "no declaration", which is how a composition
      // section calls this: it filters the fully assembled set so that embedded
      // state and link fields remain filterable. That asymmetry is tracked in
      // #454 and is not settled here.
      if (searchableFields.length > 0 && !searchableFields.includes(key)) continue;

      // traceid matches the trace-id segment of the W3C traceparent field
      if (key === 'traceid') {
        result = result.filter(item => {
          const tp = getNestedValue(item, 'traceparent');
          if (tp === undefined) return false;
          return String(tp).includes(`-${value}-`);
        });
        continue;
      }

      // Applied above, with or without q=.
      if (TIME_BOUNDS[key] && searchableFields.includes(key)) continue;

      result = result.filter(item => {
        const fieldValue = getNestedValue(item, key);
        if (fieldValue === undefined) return false; // absent field → exclude (matches SQL NULL behavior)
        if (Array.isArray(fieldValue)) {
          // SQL json_extract for array fields returns the JSON string (e.g. '["snap"]').
          // Array query values: use intersection check (mirrors SQL's json_each for array params).
          // Scalar query values: SQL does string equality against the JSON representation → always false.
          if (!Array.isArray(value)) return false;
          return value.some(v => fieldValue.some(f => String(f) === String(v)));
        }
        if (Array.isArray(value)) return value.some(v => String(fieldValue) === String(v));
        return String(fieldValue) === String(value);
      });
    }
  }

  return result;
}

/**
 * Apply pagination to an array of items.
 * Returns the standard paginated response shape used by all list endpoints.
 *
 * @param {Object[]} items - Already-filtered items
 * @param {Object} queryParams
 * @param {Object} defaults - { limit, offset, limitDefault, limitMax, offsetDefault }
 * @returns {{ items: Object[], total: number, limit: number, offset: number, hasNext: boolean }}
 */
export function paginateItems(items, queryParams = {}, defaults = {}) {
  const { limit, offset } = parsePagination(queryParams, defaults);
  const total = items.length;
  const sliced = items.slice(offset, offset + limit);
  return { items: sliced, total, limit, offset, hasNext: offset + limit < total };
}

/**
 * Sort an array of assembled items using the ?sort= query parameter.
 * JS counterpart to the SQL sort path (parseSortString + buildOrderByClause).
 *
 * Matches x-sortable semantics exactly:
 *   - No sortConfig + ?sort= → error INVALID_SORT_FIELD
 *   - sortConfig declared, no default, no ?sort= → sort by tieBreaker only (id ASC)
 *   - tieBreaker defaults to 'id' when unset; null disables it
 *   - Null values: last for ASC, first for DESC (matches SQL null ordering)
 *
 * @param {Object[]} items - Already-filtered items
 * @param {Object} queryParams - Request query parameters
 * @param {Object|undefined} sortConfig - sortable config from the section definition
 * @returns {{ items: Object[] } | { error: { code: string, message: string, field?: string } }}
 */
export function sortItems(items, queryParams = {}, sortConfig) {
  const hasClientSort = typeof queryParams.sort === 'string' && queryParams.sort.trim().length > 0;

  // Validate sort params before touching items — invalid sort is a 400 regardless
  // of whether any items matched. Matches SQL resolveOrderByClause behavior.
  if (!sortConfig) {
    if (hasClientSort) {
      return { error: { code: 'INVALID_SORT_FIELD', message: 'this endpoint does not support the sort parameter' } };
    }
    return { items: items ?? [] };
  }

  const expression = hasClientSort ? queryParams.sort : sortConfig.default;
  const parsed = parseSortString(expression, sortConfig);
  if (!parsed.ok) {
    const err = { code: parsed.code, message: parsed.message };
    if (parsed.field !== undefined) err.field = parsed.field;
    return { error: err };
  }

  if (!items || items.length === 0) return { items: items ?? [] };

  // Build effective field list: declared fields + tieBreaker (defaults to 'id')
  const tieBreaker = sortConfig.tieBreaker === undefined ? 'id' : sortConfig.tieBreaker;
  const allFields = [...(parsed.fields ?? [])];
  if (typeof tieBreaker === 'string' && tieBreaker.length > 0) {
    if (!allFields.some(f => f.name === tieBreaker)) {
      allFields.push({ name: tieBreaker, descending: false });
    }
  }

  if (allFields.length === 0) return { items };

  const sorted = [...items].sort((a, b) => {
    for (const { name, descending } of allFields) {
      const av = getNestedValue(a, name);
      const bv = getNestedValue(b, name);
      const aNull = av === undefined || av === null;
      const bNull = bv === undefined || bv === null;
      if (aNull && bNull) continue;
      // Nulls last for ASC, nulls first for DESC — matches buildOrderByClause
      if (aNull) return descending ? -1 : 1;
      if (bNull) return descending ? 1 : -1;
      const aNum = Number(av);
      const bNum = Number(bv);
      const numeric = !isNaN(aNum) && !isNaN(bNum);
      const cmp = numeric
        ? (aNum < bNum ? -1 : aNum > bNum ? 1 : 0)
        : (String(av) < String(bv) ? -1 : String(av) > String(bv) ? 1 : 0);
      if (cmp !== 0) return descending ? -cmp : cmp;
    }
    return 0;
  });

  return { items: sorted };
}

/**
 * Execute search query with filters and pagination
 * @param {Object} db - SQLite database instance
 * @param {Object} queryParams - Request query parameters
 * @param {Array} searchableFields - Fields that support search
 * @param {Object} paginationDefaults - Default pagination values
 * @param {{fields: string[], default?: string, tieBreaker?: string|null, maxFields?: number}} [sortConfig]
 *        Parsed x-sortable extension from the endpoint;
 *        undefined for endpoints without x-sortable.
 * @returns {{items: Object[], total: number, limit: number, offset: number, hasNext: boolean}
 *          | {error: {code: string, message: string, field?: string}}}
 *        On success: items + pagination metadata.
 *        On sort parse failure: an error object the list handler renders as 400.
 */
/**
 * executeSearch over a store with no SQL, using the JS query path.
 *
 * Reads the collection whole, then reuses the same filter/sort/paginate chain a
 * composition section uses. Acceptable here and not in a real database: the
 * seeded dataset is 888 records across 35 collections, and this is a mock
 * server. If that stops being true, this is the function that notices.
 *
 * `searchableFields` is passed through so that an undeclared filter is ignored
 * exactly as the SQL path ignores it — without that, the same request would
 * answer differently depending on which store was behind it.
 */
function executeSearchInJs(store, collection, queryParams, searchableFields, paginationDefaults, sortConfig) {
  const { items } = store.findAll(collection, {}, { limit: null });

  const filtered = filterItems(items, queryParams, searchableFields);
  const sorted = sortItems(filtered, queryParams, sortConfig);
  if (sorted.error) return { error: sorted.error };

  return paginateItems(sorted.items, queryParams, paginationDefaults);
}

export function executeSearch(store, collection, queryParams = {}, searchableFields = [], paginationDefaults = {}, sortConfig) {
  // A store that can hand over a SQLite handle gets the SQL path: filtering,
  // ordering and limiting happen in the statement, over the indexes created
  // with the table. Any other store is read whole and filtered in JS — the
  // same implementation a composition section already uses, since there is no
  // table to query once a section is assembled.
  //
  // Both must answer identically; tests/unit/query-conformance.test.js asserts
  // that over 35 query shapes, because the only thing holding the two paths
  // together before was a comment, and it was wrong.
  const db = sqlHandleFor(store, collection);
  if (!db) {
    return executeSearchInJs(store, collection, queryParams, searchableFields, paginationDefaults, sortConfig);
  }

  // Sort resolution happens OUTSIDE the try/catch below by design — sort
  // errors are caller-side input validation (translate to 400), not database
  // failures (which return empty results). Do not move this resolution
  // inside the try; doing so would mask sort errors as empty 200 responses.
  const orderByResult = resolveOrderByClause(queryParams, sortConfig);
  if (orderByResult.error) return { error: orderByResult.error };
  const orderByClause = orderByResult.orderBy;

  const { whereClauses, params } = buildSearchConditions(queryParams, searchableFields);
  const whereClause = buildWhereClause(whereClauses);
  const { limit, offset } = parsePagination(queryParams, paginationDefaults);

  try {
    // Get total count
    const countQuery = `SELECT COUNT(*) as count FROM resources ${whereClause}`.trim();
    const countStmt = db.prepare(countQuery);
    const countResult = countStmt.get(...params);
    const total = countResult?.count || 0;

    // Get paginated items using the resolved ORDER BY clause (may be empty
    // when sortConfig.tieBreaker is null and no client sort is provided).
    const selectQuery = `
      SELECT data FROM resources
      ${whereClause}
      ${orderByClause}
      LIMIT ? OFFSET ?
    `.trim();
    const selectStmt = db.prepare(selectQuery);
    const rows = selectStmt.all(...params, limit, offset);
    
    // Safely parse JSON, handle any parse errors
    const items = rows.map(row => {
      try {
        return JSON.parse(row.data);
      } catch (parseError) {
        console.error('Failed to parse row data:', parseError);
        return null;
      }
    }).filter(item => item !== null);
    
    // Calculate hasNext
    const hasNext = offset + limit < total;
    
    return { items, total, limit, offset, hasNext };
  } catch (error) {
    console.error('Execute search error:', error);
    console.error('Query params:', queryParams);
    console.error('Where clause:', whereClause);
    console.error('Params:', params);
    throw error;
  }
}
