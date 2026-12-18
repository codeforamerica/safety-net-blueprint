/**
 * An overlay's `replace` or `add` can be a `$ref` to a file beside it. `load`
 * reads it, relative to the overlay's file, since the build can't read files.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from '../../../src/index.js';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'overlay-refs-'));
  mkdirSync(join(dir, 'parts'));
  writeFileSync(join(dir, 'parts/expenses.yaml'), 'CountyExpenses:\n  type: object\n  properties:\n    countyCode: { type: string }\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function overlay(actions) {
  const path = join(dir, 'county.yaml');
  writeFileSync(path, JSON.stringify({ overlay: '1.0.0', info: { title: 'County', version: '1.0.0' }, 'x-domain': 'intake', actions }));
  return path;
}

describe("load reads an overlay's $refs", () => {
  test('in replace and add, relative to the overlay', () => {
    const path = overlay([
      { target: '$.components.schemas.Expenses', replace: { $ref: './parts/expenses.yaml#/CountyExpenses' } },
      { target: '$.components.schemas.CountyExpenses', add: { $ref: './parts/expenses.yaml#/CountyExpenses' } },
    ]);
    const [replaced, added] = load(path).content.actions;
    assert.deepEqual(replaced.replace, { type: 'object', properties: { countyCode: { type: 'string' } } });
    assert.deepEqual(added.add, replaced.replace);
  });

  test('a JSON Pointer any number of levels deep', () => {
    writeFileSync(join(dir, 'parts/defs.yaml'), '$defs:\n  County~Code:\n    type: string\n');
    const path = overlay([{ target: '$.components.schemas.County', replace: { $ref: './parts/defs.yaml#/$defs/County~0Code' } }]);
    assert.deepEqual(load(path).content.actions[0].replace, { type: 'string' });
  });

  test("a pointer to nothing stops the load, naming it", () => {
    const path = overlay([{ target: '$.components.schemas.County', replace: { $ref: './parts/expenses.yaml#/$defs/Missing' } }]);
    assert.throws(() => load(path), /Nothing at #\/\$defs\/Missing in \.\/parts\/expenses\.yaml/);
  });

  test("one it can't read stops the load, naming the overlay and the action", () => {
    const path = overlay([{ target: '$.components.schemas.Expenses', description: 'County expenses', replace: { $ref: './parts/missing.yaml' } }]);
    assert.throws(() => load(path), (error) => error.message.startsWith(`${path}: Replacement file not found`) && error.message.includes('(action: "County expenses")'));
  });
});
