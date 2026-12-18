/**
 * An operationId names an operation on its own, so it is unique in the set:
 * one in two documents, of one API or two, is an error on each, naming both.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc } from '../../src/doc.js';
import { readOperations, findOperation, ambiguity } from '../../src/operations.js';
import { duplicateOperationIds } from '../../src/validator/operation-id-validator.js';
import { extractsOf } from '../../src/package-commands.js';

/** An OpenAPI document at the path given, with one operation. */
const api = (file, path, operationId) => toDoc({
  path: `/s/${file}`,
  relativePath: file,
  type: 'openapi',
  content: {
    openapi: '3.1.0',
    info: { title: file, version: '1.0.0', 'x-domain': 'intake' },
    paths: { [path]: { get: { operationId, responses: { 200: { description: 'ok' } } } } },
  },
});

const check = (docs) => duplicateOperationIds({ docs, extracts: extractsOf(docs) });
const pathsOf = (findings) => [...new Set(findings.map((e) => e.path))];

describe('duplicate operationIds', () => {
  test('one in two documents is an error on each, naming both', () => {
    const a = api('domains/intake/notes-openapi.yaml', '/notes', 'listNotes');
    const b = api('packages/@x/screening/domains/intake/memos-openapi.yaml', '/memos', 'listNotes');
    const errors = check([a, b]);
    assert.deepEqual(pathsOf(errors), [a.path, b.path]);
    const error = errors.find((e) => e.path === a.path);
    assert.equal(error.rule, 'duplicate-operation-id');
    assert.equal(error.message, 'operationId "listNotes" is declared by domains/intake/notes-openapi.yaml and packages/@x/screening/domains/intake/memos-openapi.yaml. Give each operation its own; one in another package can be renamed with an overlay.');
  });

  test('so is one in two files that are one API', () => {
    const errors = check([
      api('domains/intake/notes-openapi.yaml', '/notes', 'listNotes'),
      api('packages/@x/screening/domains/intake/notes-openapi.yaml', '/screening-notes', 'listNotes'),
    ]);
    assert.equal(pathsOf(errors).length, 2);
  });

  test('distinct ids are fine', () => {
    assert.equal(check([api('domains/intake/notes-openapi.yaml', '/notes', 'listNotes'), api('domains/intake/memos-openapi.yaml', '/memos', 'listMemos')]).length, 0);
  });

  test('a reference to an id two documents declare says which', () => {
    const docs = [api('domains/intake/notes-openapi.yaml', '/notes', 'listNotes'), api('domains/intake/memos-openapi.yaml', '/memos', 'listNotes')];
    assert.equal(ambiguity('listNotes', findOperation(readOperations(docs), 'listNotes').candidates),
      '"listNotes" names more than one operation (domains/intake/notes-openapi.yaml, domains/intake/memos-openapi.yaml); give each its own operationId');
  });
});
