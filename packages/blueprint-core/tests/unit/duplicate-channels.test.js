/**
 * An event type has one source. Two hand-written AsyncAPI documents declaring
 * one are an error on each, naming both; and once the contracts generate an
 * event, a hand-written channel for it is an error of its own.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { validate } from '../../src/validate.js';
import { build } from '../../src/build.js';

/** A hand-written AsyncAPI document declaring the event types given. */
const events = (file, types, extra = {}) => toDoc({
  path: `/s/${file}`,
  relativePath: file,
  type: 'asyncapi',
  content: {
    asyncapi: '3.0.0',
    info: { title: file, version: '1.0.0', 'x-domain': 'intake' },
    channels: Object.fromEntries(types.map((type) => [type, { address: type, messages: { Event: { payload: { type: 'object' } } } }])),
    ...extra,
  },
});

/** The duplicate-channel errors validation reports, each with the document it's on. */
const duplicateChannels = (docs) => validate(docs).results
  .flatMap((r) => r.errors.filter((e) => e.rule === 'duplicate-channel').map((e) => ({ ...e, file: r.path })));
const messages = (errors) => errors.map((e) => e.message);
const pathsOf = (findings) => [...new Set(findings.map((e) => e.file))];

describe('duplicate channels', () => {
  test('one event type in two hand-written documents is an error on each, naming both', () => {
    const a = events('domains/intake/a-asyncapi.yaml', ['intake.interview.scheduled']);
    const b = events('packages/@x/screening/domains/intake/b-asyncapi.yaml', ['intake.interview.scheduled']);
    const errors = duplicateChannels([a, b]);
    assert.deepEqual(pathsOf(errors), [a.path, b.path]);
    assert.equal(messages(errors)[0], 'intake.interview.scheduled is declared by domains/intake/a-asyncapi.yaml and packages/@x/screening/domains/intake/b-asyncapi.yaml. An event type has one source: declare it in one, and refer to it from the other with $ref.');
  });

  test('a channel that refers to another with $ref describes nothing a second time', () => {
    const a = events('domains/intake/a-asyncapi.yaml', ['intake.interview.scheduled']);
    const b = events('domains/intake/b-asyncapi.yaml', []);
    b.content.channels['intake.interview.scheduled'] = { $ref: './a-asyncapi.yaml#/channels/intake.interview.scheduled' };
    assert.equal(duplicateChannels([a, b]).length, 0);
  });

  test('a document reached over a connection has its own addresses, not event types', () => {
    const a = events('domains/intake/a-asyncapi.yaml', ['/stream'], { servers: { live: { host: 'localhost', protocol: 'ws' } } });
    const b = events('domains/intake/b-asyncapi.yaml', ['/stream'], { servers: { live: { host: 'localhost', protocol: 'ws' } } });
    assert.equal(duplicateChannels([a, b]).length, 0);
  });

  test('once a state machine generates an event, a hand-written channel for it is reported, and only there', () => {
    const api = toDoc({
      path: '/s/domains/intake/intake-openapi.yaml',
      relativePath: 'domains/intake/intake-openapi.yaml',
      type: 'openapi',
      content: {
        openapi: '3.1.0',
        info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
        paths: {
          '/applications': { get: { responses: { 200: {} } } },
          '/applications/{id}': { get: { responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } } } } },
        },
        components: { schemas: { Application: { type: 'object', properties: { status: { type: 'string' } } } } },
      },
    });
    const machine = toDoc({
      path: '/s/domains/intake/intake-state-machine.yaml',
      relativePath: 'domains/intake/intake-state-machine.yaml',
      type: 'state-machine',
      content: {
        $schema: 'https://blueprint.codeforamerica.org/core/schemas/state-machine-schema.yaml', version: '1.0', domain: 'intake',
        machines: [{
          // The events a machine sends are generated from what it declares it emits.
          object: 'Application', initialState: 'draft', states: [{ id: 'draft' }, { id: 'submitted' }], emits: [{ id: 'submitted' }],
          actions: [{ id: 'submit', from: 'draft', to: 'submitted', steps: [{ emit: 'submitted' }] }],
        }],
      },
    });
    const handWritten = events('domains/intake/intake-asyncapi.yaml', ['intake.application.submitted']);
    const { results } = validate(build([api, machine, handWritten]).docs);
    const reported = results.flatMap((r) => r.errors.map((e) => ({ file: r.path, rule: e.rule, message: e.message })))
      .filter((e) => e.rule === 'channel-generated' || e.rule === 'duplicate-channel');
    assert.deepEqual(reported.map((e) => [e.file, e.rule]), [['/s/domains/intake/intake-asyncapi.yaml', 'channel-generated']]);
    assert.match(reported[0].message, /Channel "intake\.application\.submitted" is generated into domains\/intake\/intake-events-asyncapi\.yaml from the contracts\. Remove it here\./);
  });
});
