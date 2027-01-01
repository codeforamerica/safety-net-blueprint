/**
 * Handlers for the framework's metrics endpoints, listMetrics and getMetric
 * (platform-metrics-openapi.yaml), computed from the metric definitions and
 * the records the store holds.
 */

import { evaluateCEL } from '@codeforamerica/blueprint-core/cel';
import { assertFetchShaped, queryOf } from '../http/request.js';
import { storageName } from '../collection-utils.js';
import { EVENTS_COLLECTION } from '../emit-event.js';
import { parseQueryString, tokensToJsFilter } from '../query-parser.js';
import { sortItems } from '../search-engine.js';

/**
 * Apply a metric's filter, a CEL expression that reads each record as `item`
 * (`item.status == "pending"`), to a list of records.
 * Returns records where the filter evaluates to true (or all records if no filter).
 * One that does not evaluate — reading a field the record doesn't have, which
 * CEL makes an error; a filter tests for one with has() — does not match.
 */
function applyFilter(records, filter) {
  if (!filter) return records;
  return records.filter(r => {
    try {
      return evaluateCEL(filter, { item: r }) === true;
    } catch {
      return false;
    }
  });
}

/**
 * Apply the time window and the request's `q` to a collection's records.
 * @param {Array} records - All records in the collection
 * @param {Object} queryFilters - { from, to, matches }, where `matches` is the request's `q` as a predicate
 * @param {string} collection - The name the metric gives the collection
 */
function applyQueryFilters(records, queryFilters, collection) {
  let filtered = records;

  if (queryFilters.from) {
    const fromMs = new Date(queryFilters.from).getTime();
    filtered = filtered.filter(r => {
      const ts = collection === 'events' ? r.time : r.createdAt;
      return ts && new Date(ts).getTime() >= fromMs;
    });
  }

  if (queryFilters.to) {
    const toMs = new Date(queryFilters.to).getTime();
    filtered = filtered.filter(r => {
      const ts = collection === 'events' ? r.time : r.createdAt;
      return ts && new Date(ts).getTime() <= toMs;
    });
  }

  if (queryFilters.matches) filtered = filtered.filter(queryFilters.matches);

  return filtered;
}

/**
 * The records of every collection the metric definitions reference, for each
 * domain's metrics, under the name a metric gives it.
 *
 * A metric names its source collection, a ratio names a second for its
 * denominator, and a duration names both ends.
 * Collecting them from the definitions means a contract set can count whatever
 * it likes without this handler being taught about it. A metric names one of
 * its own domain's collections — `tasks` in workflow is `workflow/tasks` — or
 * `events`, the platform's event log.
 *
 * @param {{ domain: string, metrics?: object[] }[]} entries - From `extract(docs, 'metrics')`
 * @param {Object} store
 * @returns {Map<string, Record<string, object[]>>} Domain to its metrics' collections, by name
 */
function collectionsByDomain(entries, store) {
  const byDomain = new Map();
  for (const entry of entries ?? []) {
    const collections = byDomain.get(entry.domain) ?? {};
    byDomain.set(entry.domain, collections);
    const add = (definition) => {
      const name = definition?.collection;
      if (name && !(name in collections)) collections[name] = getCollection(storedAs(name, entry.domain), store);
    };
    for (const metric of entry.metrics ?? []) {
      add(metric.source);
      add(metric.total);
      add(metric.from);
      add(metric.to);
    }
  }
  return byDomain;
}

/** Where a collection a metric names is kept: the event log, or its domain's. */
function storedAs(name, domain) {
  return name === 'events' ? EVENTS_COLLECTION : storageName(domain, name);
}

/**
 * Every record in a named collection.
 *
 * Read with no limit: a store pages by default, so a metric read through the
 * default would count the first page only. And not wrapped in a try: this read
 * once named a store it was never given, and the catch turned the error into an
 * empty collection, so every metric computed zero.
 */
function getCollection(name, store) {
  return store.findAll(name, {}, { limit: null }).items;
}

/** The median of some numbers, or null for none. */
function median(numbers) {
  if (numbers.length === 0) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * A median metric's value for one record: its CEL expression's number, or a
 * duration's seconds, as CEL writes one ("1.500s"). Null when it can't be
 * worked out, such as for a record missing a field it reads.
 */
function valueOf(expression, record) {
  let value;
  try {
    value = evaluateCEL(expression, { item: record });
  } catch {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const seconds = typeof value === 'string' ? value.match(/^(-?\d+(?:\.\d+)?)s$/) : null;
  return seconds ? Number(seconds[1]) : null;
}

/**
 * Compute the scalar value for a metric.
 * @param {Object} metric - Metric definition
 * @param {Object} collections - { tasks: [], events: [] }
 * @param {Object} queryFilters - { from, to, matches }
 * @returns {number|null}
 */
function computeScalar(metric, collections, queryFilters) {
  switch (metric.aggregate) {
    case 'count': {
      const col = applyQueryFilters(collections[metric.source.collection] ?? [], queryFilters, metric.source.collection);
      return applyFilter(col, metric.source.filter).length;
    }

    case 'ratio': {
      const sourceCol = applyQueryFilters(collections[metric.source.collection] ?? [], queryFilters, metric.source.collection);
      const numerator = applyFilter(sourceCol, metric.source.filter).length;

      const totalDefinition = metric.total ?? { collection: metric.source.collection };
      const totalCol = applyQueryFilters(collections[totalDefinition.collection] ?? [], queryFilters, totalDefinition.collection);
      const denominator = applyFilter(totalCol, totalDefinition.filter).length;

      // Nothing to count yet is no value, not 0%.
      if (denominator === 0) return null;
      return numerator / denominator;
    }

    case 'median': {
      const col = applyQueryFilters(collections[metric.source.collection] ?? [], queryFilters, metric.source.collection);
      const values = applyFilter(col, metric.source.filter).map((record) => valueOf(metric.value, record)).filter((v) => v !== null);
      return median(values);
    }

    case 'duration': {
      const fromCol = applyQueryFilters(collections[metric.from.collection] ?? [], queryFilters, metric.from.collection);
      const toCol = applyQueryFilters(collections[metric.to.collection] ?? [], queryFilters, metric.to.collection);

      const fromEvents = applyFilter(fromCol, metric.from.filter);
      const toEvents = applyFilter(toCol, metric.to.filter);

      const pairBy = metric.pairBy || 'subject';

      // Build a map of pairBy value → first from-event timestamp
      const fromMap = new Map();
      for (const e of fromEvents) {
        const key = e[pairBy];
        if (key && !fromMap.has(key)) {
          fromMap.set(key, new Date(e.time ?? e.createdAt).getTime());
        }
      }

      // Compute duration for each to-event that has a matching from-event
      const durations = [];
      for (const e of toEvents) {
        const key = e[pairBy];
        if (key && fromMap.has(key)) {
          const toMs = new Date(e.time ?? e.createdAt).getTime();
          const fromMs = fromMap.get(key);
          if (toMs > fromMs) {
            durations.push(toMs - fromMs);
          }
        }
      }

      // Return median in seconds
      const medianMs = median(durations);
      return medianMs === null ? null : Math.round(medianMs / 1000);
    }

    default:
      return null;
  }
}

/**
 * Compute a grouped breakdown for a metric.
 * @param {Object} metric - Metric definition
 * @param {Object} collections - { tasks: [], events: [] }
 * @param {string} groupBy - The dimension to group by
 * @param {Object} queryFilters - { from, to, matches }
 * @returns {Object} Map of group value → computed metric value
 */
function computeBreakdown(metric, collections, groupBy, queryFilters) {
  // Determine the primary collection for groupBy
  const primaryCollectionName = metric.source?.collection ?? metric.from?.collection ?? 'tasks';
  const primaryCol = applyQueryFilters(collections[primaryCollectionName] ?? [], queryFilters, primaryCollectionName);

  // Get unique group values
  const groupValues = [...new Set(primaryCol.map(r => r[groupBy]).filter(v => v != null))];

  const breakdown = {};
  for (const groupValue of groupValues) {
    // Every collection the metrics name, narrowed to this group value
    const groupedCollections = Object.fromEntries(
      Object.entries(collections).map(([name, records]) => [name, records.filter(r => r[groupBy] === groupValue)])
    );
    breakdown[groupValue] = computeScalar(metric, groupedCollections, queryFilters);
  }

  return breakdown;
}

/**
 * Format a metric definition and its computed value as the API's Metric.
 */
function formatMetric(metric, domain, value, breakdown, computedAt) {
  return {
    domain,
    id: metric.id,
    name: metric.name,
    aggregate: metric.aggregate,
    dimensions: metric.dimensions ?? [],
    value: breakdown ? null : value,
    breakdown: breakdown ?? null,
    targets: metric.targets ?? [],
    computedAt
  };
}

const badRequest = (message, field) =>
  Response.json({ code: 'BAD_REQUEST', message, details: [{ field, message }] }, { status: 400 });

/**
 * Why a request's `q` or `groupBy` can't be applied to a metric, or null when
 * it can. Both take only the fields the metric lists as its dimensions; a `q`
 * term with no field would search every field, which has no meaning here.
 *
 * @param {object} metric
 * @param {string} domain
 * @param {object[]} tokens - The request's `q`, parsed
 * @param {string|null} groupBy
 * @returns {Response|null}
 */
function refusedQuery(metric, domain, tokens, groupBy) {
  const dimensions = metric.dimensions ?? [];
  const declared = dimensions.length > 0
    ? `Its dimensions are ${dimensions.join(', ')}.`
    : 'It has none.';
  for (const token of tokens) {
    if (token.field == null) {
      return badRequest(`q term "${token.value}" names no field. A metric's q filters by its dimensions only. ${declared}`, 'q');
    }
    if (!dimensions.includes(token.field)) {
      return badRequest(`"${token.field}" is not a dimension of ${domain}/${metric.id}. ${declared}`, 'q');
    }
  }
  if (groupBy && !dimensions.includes(groupBy)) {
    return badRequest(`"${groupBy}" is not a dimension of ${domain}/${metric.id}. ${declared}`, 'groupBy');
  }
  return null;
}

const internalError = (error) => Response.json({
  code: 'INTERNAL_ERROR',
  message: 'An unexpected error occurred',
  details: [{ message: error.message }]
}, { status: 500 });

/**
 * Handlers for the metrics endpoints, by operationId.
 *
 * @param {{ domain: string, metrics?: object[] }[]} allMetrics - From `extract(docs, 'metrics')`
 * @param {{ store: object, sortable?: object }} deps - `sortable` is listMetrics' x-sortable
 * @returns {{ listMetrics: Function, getMetric: Function }}
 */
export function metricsHandlers(allMetrics, { store, sortable } = {}) {
  return {
    // Every metric, each computed over the time window. `q` searches the
    // metrics, as a list's `q` searches its items.
    listMetrics: (request) => {
      const query = queryOf(assertFetchShaped(request, 'listMetrics'));
      try {
        const queryFilters = { from: query.from || null, to: query.to || null };
        const limit = parseInt(query.limit) || 20;
        const offset = parseInt(query.offset) || 0;
        const computedAt = new Date().toISOString();

        // Every collection the metric definitions name, looked up once per
        // request rather than per metric.
        const collections = collectionsByDomain(allMetrics, store);

        let items = (allMetrics ?? []).flatMap((entry) => (entry.metrics ?? []).map((metric) =>
          formatMetric(metric, entry.domain, computeScalar(metric, collections.get(entry.domain) ?? {}, queryFilters), null, computedAt)));
        if (query.q) {
          const lower = query.q.toLowerCase();
          items = items.filter((item) => [item.domain, item.id, item.name].some((text) => text.toLowerCase().includes(lower)));
        }

        const sorted = sortItems(items, query, sortable);
        if (sorted.error) return badRequest(sorted.error.message, 'sort');

        const total = sorted.items.length;
        return Response.json({
          items: sorted.items.slice(offset, offset + limit),
          total,
          limit,
          offset,
          hasNext: offset + limit < total
        });
      } catch (error) {
        console.error('Metrics list handler error:', error);
        return internalError(error);
      }
    },

    // One domain's metric, computed over the records its `q` matches within
    // the time window, and grouped by one of its dimensions on request.
    getMetric: (request, { params }) => {
      const query = queryOf(assertFetchShaped(request, 'getMetric'));
      try {
        // Every metrics file of the domain, not only its first.
        const metric = (allMetrics ?? []).filter((entry) => entry.domain === params.domain)
          .flatMap((entry) => entry.metrics ?? [])
          .find((m) => m.id === params.metricId);
        if (!metric) {
          return Response.json({
            code: 'NOT_FOUND',
            message: `No metric "${params.metricId}" in domain "${params.domain}"`
          }, { status: 404 });
        }

        const tokens = query.q ? parseQueryString(query.q) : [];
        const groupBy = query.groupBy || null;
        const refused = refusedQuery(metric, params.domain, tokens, groupBy);
        if (refused) return refused;

        const queryFilters = {
          from: query.from || null,
          to: query.to || null,
          matches: tokens.length > 0 ? tokensToJsFilter(tokens) : null
        };
        const own = collectionsByDomain(allMetrics, store).get(params.domain) ?? {};
        const breakdown = groupBy ? computeBreakdown(metric, own, groupBy, queryFilters) : null;
        const value = breakdown ? null : computeScalar(metric, own, queryFilters);

        return Response.json(formatMetric(metric, params.domain, value, breakdown, new Date().toISOString()));
      } catch (error) {
        console.error('Metrics get handler error:', error);
        return internalError(error);
      }
    },
  };
}
