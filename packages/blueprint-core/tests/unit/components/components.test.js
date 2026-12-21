/**
 * The components export: what it holds, and that nothing else in core loads
 * it or Lit, which are optional peer dependencies.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { BUILDING_BLOCKS, plainRenderers, BlueprintElement, clientsContext, renderersContext } from '@codeforamerica/blueprint-core/components';

const CORE = fileURLToPath(new URL('../../../', import.meta.url));

test('the plain renderer set supplies every building block, and nothing else', () => {
  assert.deepEqual(Object.keys(plainRenderers).sort(), Object.keys(BUILDING_BLOCKS).sort());
  for (const block of Object.values(plainRenderers)) assert.equal(typeof block, 'function');
});

test('the context keys are strings, so copies of the module match', () => {
  assert.equal(clientsContext, 'blueprint-clients');
  assert.equal(renderersContext, 'blueprint-renderers');
});

test('a component draws with the plain set until the page provides one', () => {
  customElements.define('test-blueprint-element', class extends BlueprintElement {});
  const element = new (customElements.get('test-blueprint-element'))();
  assert.deepEqual(Object.keys(element.blocks).sort(), Object.keys(BUILDING_BLOCKS).sort());
  assert.deepEqual(element.clients, {});
});

/**
 * Import each entry in a fresh Node that refuses to resolve Lit or the
 * components, and say which, if any, tried to.
 */
function loadsLit(entries) {
  const hooks = `export async function resolve(specifier, context, next) {
    if (/^(lit|@lit\\/)/.test(specifier) || /\\/components(\\/|$)/.test(specifier)) throw new Error('LOADED ' + specifier);
    return next(specifier, context);
  }`;
  const script = `import { register } from 'node:module';
    register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hooks)}));
    for (const entry of ${JSON.stringify(entries)}) {
      try { await import(entry); } catch (error) { if (String(error.message).includes('LOADED')) { console.log(entry); continue; } throw error; }
    }`;
  return execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: CORE, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
}

test('core\'s other entry points load neither Lit nor the components', () => {
  const others = ['@codeforamerica/blueprint-core', '@codeforamerica/blueprint-core/browser', '@codeforamerica/blueprint-core/cel'];
  assert.deepEqual(loadsLit([...others, '@codeforamerica/blueprint-core/components']), ['@codeforamerica/blueprint-core/components']);
});
