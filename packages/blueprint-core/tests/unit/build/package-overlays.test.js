/**
 * A contract package's own overlays are part of it: the build applies them
 * wherever the package is used, before the set's, in the order discover lists
 * the packages, each after the packages it uses.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../../../src/build.js';
import { doc } from '../../helpers/docs.js';

const api = doc(
  { openapi: '3.1.0', info: { title: 'Permits', version: '1.0.0', description: 'as written', 'x-domain': 'permits' }, paths: {} },
  { relativePath: 'packages/@x/permits/permits-openapi.yaml', type: 'openapi', url: 'https://example.org/permits/permits-openapi.yaml' },
);

/** An overlay setting the API's description, in a package's folder or the set's. */
const overlayIn = (relativePath, description) => doc(
  {
    overlay: '1.0.0',
    info: { title: description, version: '1.0.0' },
    'x-domain': 'permits',
    actions: [{ target: '$.info.description', update: description }],
  },
  { relativePath, type: 'overlay' },
);

const description = (result) => result.docs.find((d) => d.type === 'openapi').content.info.description;

describe("a package's own overlays", () => {
  test('apply without being given', () => {
    const result = build([api, overlayIn('packages/@x/permits/overlays/a.yaml', 'from permits')]);
    assert.equal(description(result), 'from permits');
  });

  test("apply in the order the documents list their packages, and before the set's", () => {
    const inspections = overlayIn('packages/inspections/overlays/a.yaml', 'from inspections');
    const permits = overlayIn('packages/@x/permits/overlays/a.yaml', 'from permits');
    assert.equal(description(build([api, permits, inspections])), 'from inspections');
    assert.equal(description(build([api, inspections, permits])), 'from permits');

    const own = { ...overlayIn('overlays/a.yaml', 'from the set').content };
    assert.equal(description(build([api, inspections, permits], { overlays: [own] })), 'from the set');
  });

  test("the set's own overlay files aren't applied unless given", () => {
    const result = build([api, overlayIn('overlays/a.yaml', 'from the set')]);
    assert.equal(description(result), 'as written');
  });
});
