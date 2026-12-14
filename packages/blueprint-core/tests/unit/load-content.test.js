/**
 * `load` makes a Doc from content in hand, in Node and in a page, and that's
 * how a document's content is changed: its refs and model follow the new
 * content. A Doc is frozen, so assigning a field throws instead of leaving its
 * refs and model describing the old content.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../src/index.js';
import { load as loadInPage } from '../../src/browser.js';

const api = (paths) => ({ openapi: '3.1.0', info: { title: 'Intake', version: '1', 'x-domain': 'intake' }, paths });
const file = { path: '/set/intake-openapi.yaml', relativePath: 'intake-openapi.yaml', type: 'openapi' };

test('given content, load reads no file and works out refs and model from it', () => {
  const doc = load({ ...file, content: api({ '/applications/{applicationId}': {} }) });
  assert.deepEqual(doc.model.resources.map((r) => r.paths.item), ['/applications/{applicationId}']);
});

test('load({ ...doc, content }) makes the document again, following the new content', () => {
  const before = load({ ...file, content: api({ '/applications/{applicationId}': {} }) });
  const after = load({ ...before, content: api({ '/incomes/{incomeId}': {} }) });
  assert.equal(after.path, before.path);
  assert.deepEqual(after.model.resources.map((r) => r.paths.item), ['/incomes/{incomeId}']);
});

test("in Node, load finds the type from the content when it isn't given", () => {
  const { type, ...untyped } = file;
  assert.equal(load({ ...untyped, content: api({}) }).type, 'openapi');
});

test("in a page, load takes content, and refuses a path, since it can't read files", () => {
  assert.equal(loadInPage({ ...file, content: api({}) }).type, 'openapi');
  assert.throws(() => loadInPage({ path: '/set/intake-openapi.yaml' }), /in Node only/);
});

test('a Doc is frozen, so assigning its content throws', () => {
  const doc = load({ ...file, content: api({}) });
  assert.throws(() => { doc.content = api({ '/x/{id}': {} }); }, TypeError);
});
