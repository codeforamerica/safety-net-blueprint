/**
 * A ruleset's name is a name in its domain. A state machine's `evaluate:`
 * step evaluates its own domain's rulesets, and an annotation annotates its
 * own domain's, so another domain's ruleset of the same name is never the one
 * meant.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { validate } from '../../../src/validate.js';

const rules = (domain, ruleset) => toDoc({
  path: `/set/domains/${domain}/${domain}-rules.yaml`,
  relativePath: `domains/${domain}/${domain}-rules.yaml`,
  type: 'rules',
  content: {
    domain,
    rulesets: {
      [ruleset]: {
        inputs: { person: { type: 'object', properties: { hoursWorked: { type: 'number' } } } },
        outputs: { meetsHours: {} },
        facts: [{ path: 'meetsHours', expression: 'person.hoursWorked >= 80.0' }],
      },
    },
  },
});

const machine = (domain, evaluate) => toDoc({
  path: `/set/domains/${domain}/${domain}-state-machine.yaml`,
  relativePath: `domains/${domain}/${domain}-state-machine.yaml`,
  type: 'state-machine',
  content: {
    domain,
    machines: [{ object: 'Application', procedures: [{ id: 'check', steps: [{ evaluate }] }] }],
  },
});

const annotations = (domain, key) => toDoc({
  path: `/set/domains/${domain}/${domain}-annotations.yaml`,
  relativePath: `domains/${domain}/${domain}-annotations.yaml`,
  type: 'annotations',
  content: { version: '1.0', domain, facts: { [key]: { design: 'A note.' } } },
});

const messages = (docs, rule) => validate(docs).results
  .flatMap((r) => r.errors)
  .filter((e) => e.rule === rule)
  .map((e) => e.message);

test('evaluate: names a ruleset of its machine\'s own domain', () => {
  assert.deepEqual(messages([rules('intake', 'hours'), machine('intake', 'hours')], 'unknown-ruleset'), []);
});

test('evaluate: naming another domain\'s ruleset is refused, naming the domain that has it', () => {
  assert.deepEqual(messages([rules('eligibility', 'hours'), machine('intake', 'hours')], 'unknown-ruleset'), [
    'evaluate: "hours" is not a ruleset of intake; eligibility has one. A step evaluates its own domain\'s rulesets.',
  ]);
});

test('evaluate: naming no ruleset anywhere is refused', () => {
  assert.deepEqual(messages([machine('intake', 'hours')], 'unknown-ruleset'), [
    'evaluate: "hours" names no ruleset of intake.',
  ]);
});

test('an annotation is checked against its own domain\'s ruleset, whatever another domain has of the name', () => {
  const docs = [rules('intake', 'hours'), rules('eligibility', 'hours'), annotations('eligibility', 'hours.meetsHours')];
  const errors = validate(docs).results.flatMap((r) => r.errors).filter((e) => /Ruleset|Fact/.test(e.message));
  assert.deepEqual(errors, []);
});

test('an annotation of another domain\'s ruleset names that domain', () => {
  const errors = validate([rules('intake', 'hours'), annotations('eligibility', 'hours.meetsHours')]).results
    .flatMap((r) => r.errors).map((e) => e.message);
  assert.ok(errors.some((m) => m.includes('Ruleset "hours" belongs to intake, but is annotated in "eligibility".')), errors.join('\n'));
});
