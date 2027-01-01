/**
 * A polymorphic reference's kinds of record come from the registry its type
 * field names: the registry pass writes the values, and this one the mapping,
 * each entry saying which resource it is or that it's outside the contracts.
 * A type field nothing gave values accepts none.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../../src/doc.js';
import { injectEnumSources } from '../../../src/build/enum-sources.js';
import { resolvePolymorphicTypes } from '../../../src/build/polymorphic-types.js';
import { valueList } from '../../../src/schema-values.js';

const api = (subjectType) => toDoc({
  relativePath: 'domains/notes/notes-openapi.yaml',
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: 'Notes', version: '1.0.0', 'x-domain': 'notes' },
    paths: {},
    components: {
      schemas: {
        Note: {
          type: 'object',
          properties: {
            subjectType,
            subjectId: { type: 'string', 'x-relationship': { resource: 'Polymorphic', discriminator: { propertyName: 'subjectType' } } },
          },
        },
      },
    },
  },
});

const kinds = (relativePath, entries) => toDoc({
  relativePath,
  type: 'registry',
  content: { domain: 'notes', type: 'note-subjects', entries },
});

const built = (docs) => {
  const { docs: out } = resolvePolymorphicTypes(injectEnumSources(docs).docs);
  return out.find((doc) => doc.type === 'openapi').content.components.schemas.Note.properties;
};

test('the values and the mapping come from every file of the registry, each entry a resource or outside the contracts', () => {
  const note = built([
    api({ type: 'string', 'x-enum-source': { registry: 'note-subjects' } }),
    kinds('domains/notes/notes-registry-note-subjects.yaml', {}),
    kinds('domains/notes/intake-note-subjects.yaml', { application_member: { description: 'A member', resource: 'ApplicationMember', domain: 'intake' } }),
    kinds('domains/notes/chat-note-subjects.yaml', { chat: { description: 'A chat', external: true } }),
  ]);
  assert.deepEqual(valueList(note.subjectType), ['application_member', 'chat']);
  assert.deepEqual(note.subjectId['x-relationship'].discriminator.mapping, {
    application_member: { resource: 'ApplicationMember', domain: 'intake' },
    chat: 'External',
  });
});

test('a registry nobody added to leaves the type field accepting nothing', () => {
  const note = built([
    api({ type: 'string', 'x-enum-source': { registry: 'note-subjects' } }),
    kinds('domains/notes/notes-registry-note-subjects.yaml', {}),
  ]);
  assert.deepEqual(note.subjectType.not, {});
  assert.equal(note.subjectType.enum, undefined);
  assert.deepEqual(note.subjectId['x-relationship'].discriminator.mapping, {});
});

test('a type field with no values and no registry accepts nothing too', () => {
  const note = built([api({ type: 'string' })]);
  assert.deepEqual(note.subjectType.not, {});
});
