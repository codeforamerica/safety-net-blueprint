/**
 * Metrics are computed from what the store holds — all of it, read from the
 * store the handler was given — and filtered and grouped only by the fields a
 * metric lists as its dimensions.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { createMemoryStore } from '../../src/stores/memory-store.js';
import { metricsHandlers } from '../../src/handlers/metrics-handler.js';

const metrics = [{
  domain: 'intake',
  metrics: [{
    id: 'applications_submitted',
    name: 'Applications Submitted',
    aggregate: 'count',
    source: { collection: 'events', filter: 'item.type == "intake.application.submitted"' },
  }],
}];

/** GET /platform/metrics/{domain}/{metricId}, answered by the getMetric handler. */
const get = (definitions, store, domain, metricId, query = '') => metricsHandlers(definitions, { store })
  .getMetric(new Request(`http://localhost/platform/metrics/${domain}/${metricId}${query}`), { params: { domain, metricId } });

const valueOf = async (store, query = '') =>
  (await (await get(metrics, store, 'intake', 'applications_submitted', query)).json()).value;

const submitted = (n, time) => ({ id: `e${n}`, type: 'intake.application.submitted', time });

test('counts the events in the store it was given', async () => {
  const store = createMemoryStore();
  store.append('platform/events', submitted(1, '2024-01-01T00:00:00Z'));
  store.append('platform/events', { id: 'other', type: 'intake.application.closed', time: '2024-01-01T00:00:00Z' });
  assert.strictEqual(await valueOf(store), 1);
});

test('counts every record, not one page of them', async () => {
  const store = createMemoryStore();
  for (let n = 0; n < 30; n++) store.append('platform/events', submitted(n, '2024-01-01T00:00:00Z'));
  assert.strictEqual(await valueOf(store), 30);
});

test('windows events by when they happened', async () => {
  const store = createMemoryStore();
  store.append('platform/events', submitted(1, '2024-01-01T00:00:00Z'));
  store.append('platform/events', submitted(2, '2024-03-01T00:00:00Z'));
  assert.strictEqual(await valueOf(store, '?from=2024-02-01T00:00:00Z'), 1);
});

const compute = async (definition, store) =>
  (await get([{ domain: 'intake', metrics: [definition] }], store, 'intake', definition.id)).json();

test('a duration pairs events by the record they are about', async () => {
  const store = createMemoryStore();
  const event = (id, type, subject, time) => store.append('platform/events', { id, type, subject, time });
  event('s1', 'intake.application.submitted', 'app-1', '2024-01-01T00:00:00Z');
  event('c1', 'intake.application.closed', 'app-1', '2024-01-03T00:00:00Z');
  event('s2', 'intake.application.submitted', 'app-2', '2024-01-01T00:00:00Z');
  event('c2', 'intake.application.closed', 'app-2', '2024-01-05T00:00:00Z');

  const result = await compute({
    id: 'processing_time',
    name: 'Processing time',
    aggregate: 'duration',
    from: { collection: 'events', filter: 'item.type == "intake.application.submitted"' },
    to: { collection: 'events', filter: 'item.type == "intake.application.closed"' },
  }, store);

  // Two days and four days, paired by subject with no pairBy given: a median of three days, in seconds.
  assert.strictEqual(result.value, 3 * 24 * 60 * 60);
});

test("a median is the middle of its value, worked out from each record: a number, or a duration's seconds", async () => {
  const store = createMemoryStore();
  const line = (id, time, endedAt, confidence) => store.append('platform/events', { id, type: 'transcription.session.line_finished', time, data: { endedAt, confidence } });
  line('l1', '2024-01-01T10:00:02Z', '2024-01-01T10:00:01Z', 0.9);
  line('l2', '2024-01-01T10:00:05Z', '2024-01-01T10:00:02Z', 0.7);
  line('l3', '2024-01-01T10:00:09.5Z', '2024-01-01T10:00:08Z', 0.8);
  store.append('platform/events', { id: 'other', type: 'transcription.session.connected', time: '2024-01-01T10:00:00Z', data: {} });
  const source = { collection: 'events', filter: 'item.type == "transcription.session.line_finished"' };

  const lag = await compute({ id: 'lag', name: 'Lag', aggregate: 'median', source, value: 'timestamp(item.time) - timestamp(item.data.endedAt)' }, store);
  assert.strictEqual(lag.value, 1.5, '1, 3 and 1.5 seconds');
  const confidence = await compute({ id: 'confidence', name: 'Confidence', aggregate: 'median', source, value: 'item.data.confidence' }, store);
  assert.strictEqual(confidence.value, 0.8);
  const none = await compute({ id: 'missing', name: 'Missing', aggregate: 'median', source, value: 'item.data.wordCount' }, store);
  assert.strictEqual(none.value, null, 'a value no record has is no value');
});

test('a ratio with nothing to count is no value, not 0', async () => {
  const result = await compute({ id: 'failure_rate', name: 'Failure rate', aggregate: 'ratio',
    source: { collection: 'events', filter: 'item.type == "x.failed"' }, total: { collection: 'events' } }, createMemoryStore());
  assert.strictEqual(result.value, null);
});

test('a filter can ask whether any entry of a list matches', async () => {
  const store = createMemoryStore();
  store.insertResource('intake/applications', { id: 'a', slaInfo: [{ status: 'running' }, { status: 'breached' }] });
  store.insertResource('intake/applications', { id: 'b', slaInfo: [{ status: 'running' }] });

  const result = await compute({
    id: 'breach_rate',
    name: 'Breach rate',
    aggregate: 'ratio',
    source: { collection: 'applications', filter: 'item.slaInfo.exists(entry, entry.status == "breached")' },
    total: { collection: 'applications' },
  }, store);

  assert.strictEqual(result.value, 0.5);
});

test('a breakdown groups any collection the metric names', async () => {
  const store = createMemoryStore();
  store.insertResource('intake/applications', { id: 'a', county: 'north', status: 'withdrawn' });
  store.insertResource('intake/applications', { id: 'b', county: 'north', status: 'submitted' });
  store.insertResource('intake/applications', { id: 'c', county: 'south', status: 'submitted' });

  const response = await get([{ domain: 'intake', metrics: [{
    id: 'withdrawal_rate',
    name: 'Withdrawal rate',
    aggregate: 'ratio',
    source: { collection: 'applications', filter: 'item.status == "withdrawn"' },
    total: { collection: 'applications' },
    dimensions: ['county'],
  }] }], store, 'intake', 'withdrawal_rate', '?groupBy=county');

  assert.strictEqual(response.status, 200);
  assert.deepStrictEqual((await response.json()).breakdown, { north: 0.5, south: 0 });
});

test('a filter counts records without a field by testing for it with has()', async () => {
  const store = createMemoryStore();
  // The mock leaves a field off a record until something sets it.
  store.insertResource('workflow/tasks', { id: 'a', status: 'pending' });
  store.insertResource('workflow/tasks', { id: 'b', status: 'pending', assignedToId: 'worker-1' });

  const response = await get([{ domain: 'workflow', metrics: [{
    id: 'unassigned', name: 'Unassigned', aggregate: 'count',
    source: { collection: 'tasks', filter: '!has(item.assignedToId) || item.assignedToId == null' },
  }] }], store, 'workflow', 'unassigned');
  assert.strictEqual((await response.json()).value, 1);
});

test('a CEL filter can combine conditions and ask whether a nested field is there', async () => {
  const store = createMemoryStore();
  const event = (id, type, data) => store.append('platform/events', { id, type, data, time: '2024-01-01T00:00:00Z' });
  event('e1', 'workflow.task.escalated', { reason: 'sla_deadline_approaching' });
  event('e2', 'workflow.task.escalated', { reason: 'manual' });
  event('e3', 'workflow.task.escalated', {});
  event('e4', 'workflow.task.claimed', { reason: 'sla_deadline_approaching' });

  const result = await compute({
    id: 'warnings',
    name: 'Warnings',
    aggregate: 'count',
    source: { collection: 'events', filter: 'item.type == "workflow.task.escalated" && has(item.data.reason) && item.data.reason == "sla_deadline_approaching"' },
  }, store);

  assert.strictEqual(result.value, 1);
});

test('a record without a field the filter reads does not match', async () => {
  const store = createMemoryStore();
  store.insertResource('intake/applications', { id: 'a', status: 'withdrawn' });
  store.insertResource('intake/applications', { id: 'b' });

  const result = await compute({
    id: 'withdrawn',
    name: 'Withdrawn',
    aggregate: 'count',
    source: { collection: 'applications', filter: 'item.status == "withdrawn"' },
  }, store);

  assert.strictEqual(result.value, 1);
});

test('a JSON Logic filter is not evaluated, so it matches nothing', async () => {
  const store = createMemoryStore();
  store.insertResource('intake/applications', { id: 'a', status: 'withdrawn' });

  const result = await compute({
    id: 'withdrawn',
    name: 'Withdrawn',
    aggregate: 'count',
    source: { collection: 'applications', filter: { '==': [{ var: 'status' }, 'withdrawn'] } },
  }, store);

  assert.strictEqual(result.value, 0);
});

const pending = [{ domain: 'workflow', metrics: [{
  id: 'tasks_in_queue', name: 'Tasks in queue', aggregate: 'count',
  source: { collection: 'tasks', filter: 'item.status == "pending"' },
  dimensions: ['queueId', 'programType'],
}] }];

const pendingTasks = () => {
  const store = createMemoryStore();
  store.insertResource('workflow/tasks', { id: 'a', status: 'pending', queueId: 'q1', programType: 'snap', assignedToId: 'w1' });
  store.insertResource('workflow/tasks', { id: 'b', status: 'pending', queueId: 'q1', programType: 'tanf' });
  store.insertResource('workflow/tasks', { id: 'c', status: 'pending', queueId: 'q2', programType: 'snap' });
  return store;
};

test('q counts only the records that match it, on the metric\'s dimensions', async () => {
  const response = await get(pending, pendingTasks(), 'workflow', 'tasks_in_queue', '?q=queueId:q1 programType:snap,tanf');
  assert.strictEqual((await response.json()).value, 2);
});

test('q naming a field that is not a dimension is refused, listing the dimensions', async () => {
  const response = await get(pending, pendingTasks(), 'workflow', 'tasks_in_queue', '?q=assignedToId:w1');
  assert.strictEqual(response.status, 400);
  assert.strictEqual((await response.json()).message,
    '"assignedToId" is not a dimension of workflow/tasks_in_queue. Its dimensions are queueId, programType.');
});

test('a q term with no field is refused', async () => {
  const response = await get(pending, pendingTasks(), 'workflow', 'tasks_in_queue', '?q=snap');
  assert.strictEqual(response.status, 400);
  assert.match((await response.json()).message, /q term "snap" names no field/);
});

test('groupBy takes only a dimension', async () => {
  const grouped = await get(pending, pendingTasks(), 'workflow', 'tasks_in_queue', '?groupBy=programType');
  assert.deepStrictEqual((await grouped.json()).breakdown, { snap: 2, tanf: 1 });

  const refused = await get(pending, pendingTasks(), 'workflow', 'tasks_in_queue', '?groupBy=status');
  assert.strictEqual(refused.status, 400);
});

test('a metric is found by its domain, so another domain\'s metric of the id is not it', async () => {
  const response = await get(pending, pendingTasks(), 'intake', 'tasks_in_queue');
  assert.strictEqual(response.status, 404);
  assert.strictEqual((await response.json()).message, 'No metric "tasks_in_queue" in domain "intake"');
});

test('the list has every domain\'s metrics, each naming its domain and dimensions; q searches them', async () => {
  const definitions = [...pending, ...metrics];
  const list = (query = '') => metricsHandlers(definitions, { store: pendingTasks() })
    .listMetrics(new Request(`http://localhost/platform/metrics${query}`));

  const all = await (await list()).json();
  assert.deepStrictEqual(all.items.map((item) => [item.domain, item.id, item.dimensions]),
    [['workflow', 'tasks_in_queue', ['queueId', 'programType']], ['intake', 'applications_submitted', []]]);

  const found = await (await list('?q=intake')).json();
  assert.deepStrictEqual(found.items.map((item) => item.id), ['applications_submitted']);
});
