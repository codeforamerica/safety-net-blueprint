/**
 * A domain's SLA types, metrics and rulesets are every one its files define,
 * so each is defined once in the domain, whichever file it is in. A
 * registry's entries are every one its domain's files of its type define, so
 * each is defined once in the registry.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { validate } from '../../../src/validate.js';

const slaTypes = (domain, file, ids) => toDoc({
  path: `/set/domains/${domain}/${file}`,
  relativePath: `domains/${domain}/${file}`,
  type: 'sla-types',
  content: { version: '1.0', domain, slaTypes: ids.map((id) => ({ id, name: id, duration: { amount: 30, unit: 'days' } })) },
});

const metrics = (domain, file, ids) => toDoc({
  path: `/set/domains/${domain}/${file}`,
  relativePath: `domains/${domain}/${file}`,
  type: 'metrics',
  content: { version: '1.0', domain, metrics: ids.map((id) => ({ id, name: id, description: id, aggregate: 'count', source: { collection: 'events' } })) },
});

const registry = (domain, file, type, ids) => toDoc({
  path: `/set/${file}`,
  relativePath: file,
  type: 'registry',
  content: { version: '1.0.0', domain, type, entries: Object.fromEntries(ids.map((id) => [id, { description: id }])) },
});

const findings = (docs) => validate(docs).results
  .flatMap((r) => r.errors)
  .filter((e) => ['duplicate-sla-type', 'duplicate-metric', 'duplicate-ruleset', 'duplicate-registry-entry'].includes(e.rule));

test('an SLA type id two files of one domain define is reported against both', () => {
  const errors = findings([
    slaTypes('workflow', 'workflow-sla-types.yaml', ['snap_expedited']),
    slaTypes('workflow', 'workflow-sla-types-state.yaml', ['snap_expedited', 'medicaid']),
  ]);
  assert.equal(errors.length, 2);
  assert.equal(errors[0].message,
    'workflow defines the SLA type "snap_expedited" 2 times: domains/workflow/workflow-sla-types.yaml, domains/workflow/workflow-sla-types-state.yaml. '
    + 'Each SLA type is defined once in its domain; to change one a package defines, use an overlay.');
});

test('one SLA type id in two domains is two SLA types', () => {
  assert.deepEqual(findings([
    slaTypes('workflow', 'workflow-sla-types.yaml', ['standard']),
    slaTypes('intake', 'intake-sla-types.yaml', ['standard']),
  ]), []);
});

test('a metric id defined twice in one file is reported', () => {
  const [error] = findings([metrics('workflow', 'workflow-metrics.yaml', ['tasks_in_queue', 'tasks_in_queue'])]);
  assert.equal(error.rule, 'duplicate-metric');
  assert.match(error.message, /^workflow defines the metric "tasks_in_queue" 2 times/);
});

const rules = (domain, file, names) => toDoc({
  path: `/set/domains/${domain}/${file}`,
  relativePath: `domains/${domain}/${file}`,
  type: 'rules',
  content: { domain, rulesets: Object.fromEntries(names.map((name) => [name, { facts: [] }])) },
});

test('a ruleset two rules files of one domain define is reported, and one in two domains is not', () => {
  const [error] = findings([
    rules('intake', 'intake-rules.yaml', ['interviewFlags']),
    rules('intake', 'intake-rules-state.yaml', ['interviewFlags']),
    rules('eligibility', 'eligibility-rules.yaml', ['interviewFlags']),
  ]);
  assert.equal(error.rule, 'duplicate-ruleset');
  assert.match(error.message, /^intake defines the ruleset "interviewFlags" 2 times: domains\/intake\/intake-rules\.yaml, domains\/intake\/intake-rules-state\.yaml\./);
});

test('a registry entry id a package and the set both define is reported against both', () => {
  const errors = findings([
    registry('documents', 'packages/@x/documents/documents-registry-file-kinds.yaml', 'file-kinds', ['pay-stub']),
    registry('documents', 'documents-registry-file-kinds.yaml', 'file-kinds', ['pay-stub', 'lease']),
  ]);
  assert.equal(errors.length, 2);
  assert.equal(errors[0].message,
    'documents defines the file-kinds registry entry "pay-stub" 2 times: packages/@x/documents/documents-registry-file-kinds.yaml, documents-registry-file-kinds.yaml. '
    + 'Each registry entry is defined once in its registry; to change one a package defines, use an overlay.');
});

test('entries a set adds to a package\'s registry, with ids of their own, are no error', () => {
  assert.deepEqual(findings([
    registry('documents', 'packages/@x/documents/documents-registry-file-kinds.yaml', 'file-kinds', ['pay-stub']),
    registry('documents', 'documents-registry-file-kinds.yaml', 'file-kinds', ['lease']),
  ]), []);
});

test('one entry id in two registries of a domain is two entries', () => {
  assert.deepEqual(findings([
    registry('documents', 'documents-registry-file-kinds.yaml', 'file-kinds', ['other']),
    registry('documents', 'documents-registry-retention.yaml', 'retention', ['other']),
  ]), []);
});
