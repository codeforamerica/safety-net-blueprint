/**
 * The client generator exports the named string enums a spec's external refs
 * reach, so a client can list their values at runtime. A spec's relative refs
 * resolve from where it sits in the set, so one two folders deep still
 * reaches ../../defs/enums.yaml.
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import yaml from 'js-yaml';
import { discover, load } from '@codeforamerica/blueprint-core';
import { collectNamedEnumDefs } from '../../scripts/collect-named-enum-defs.js';

let root;
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'named-enums-'))); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

const write = (path, content) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), yaml.dump(content));
};

test('a spec two folders deep in a folder of the set, as a package is, gets the enums its ../../ refs reach', () => {
  write('framework/defs/enums.yaml', { $schema: 'https://json-schema.org/draft/2020-12/schema', $defs: { RoleType: { type: 'string', enum: ['readonly', 'admin'] } } });
  write('framework/domains/intake/intake-openapi.yaml', {
    openapi: '3.1.0',
    info: { title: 'Intake', version: '1.0.0', 'x-domain': 'intake' },
    paths: {},
    components: { schemas: { Member: { type: 'object', properties: { role: { $ref: '../../defs/enums.yaml#/$defs/RoleType' } } } } },
  });
  const docs = discover(root).map(load);
  assert.deepEqual(collectNamedEnumDefs(join(root, 'framework/domains/intake/intake-openapi.yaml'), docs), [{ name: 'RoleType', values: ['readonly', 'admin'] }]);
});
