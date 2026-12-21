/**
 * The components export: what it holds, and that nothing else in core loads
 * it or Lit, which are optional peer dependencies.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { BUILDING_BLOCKS, plainRenderers, BlueprintElement, clientsContext, renderersContext, errorEvent, EventStream } from '@codeforamerica/blueprint-core/web-components';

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

test('a failed call fires blueprint-error, with an Error of what the person is told and what went wrong', () => {
  customElements.define('test-failing-element', class extends BlueprintElement {});
  const element = new (customElements.get('test-failing-element'))();
  const heard = [];
  element.addEventListener(errorEvent, (event) => heard.push(event));
  const cause = new TypeError('Failed to fetch');
  assert.equal(element.failed('Couldn\'t load the settings.', cause), 'Couldn\'t load the settings.');
  assert.equal(errorEvent, 'blueprint-error');
  assert.equal(heard.length, 1);
  assert.ok(heard[0].bubbles && heard[0].composed, 'heard by the page, from anywhere in it');
  assert.ok(heard[0].detail instanceof Error);
  assert.equal(heard[0].detail.message, 'Couldn\'t load the settings.');
  assert.equal(heard[0].detail.cause, cause);
});

/**
 * A stand-in component and platform client: what the stream's client is
 * given, and what the component is told failed.
 */
function following() {
  const failed = [];
  const asked = [];
  const platform = { streamEvents: async (options) => { asked.push(options); return { stream: (async function* () {})() }; } };
  const host = { clients: { platform }, addController() {}, failed: (message, cause) => failed.push({ message, cause }) };
  const stream = new EventStream(host, () => ({ subject: 'p1' }), () => {});
  stream.hostConnected();
  return { failed, asked };
}

test('a lost connection is tried again, as EventSource does, with nothing reported', () => {
  const { failed, asked } = following();
  asked[0].onSseError(new TypeError('network error'));
  assert.equal(asked[0].signal.aborted, false);
  assert.deepEqual(failed, []);
});

test('an error answer stops the stream, reported once', () => {
  const { failed, asked } = following();
  const answer = new Error('SSE failed: 502 Bad Gateway');
  asked[0].onSseError(answer);
  asked[0].onSseError(answer);
  assert.equal(asked[0].signal.aborted, true);
  assert.deepEqual(failed, [{ message: 'Stopped following updates.', cause: answer }]);
});

/**
 * Import each entry in a fresh Node that refuses to resolve Lit or the
 * components, and say which, if any, tried to.
 */
function loadsLit(entries) {
  const hooks = `export async function resolve(specifier, context, next) {
    if (/^(lit|@lit\\/)/.test(specifier) || /\\/web-components(\\/|$)/.test(specifier)) throw new Error('LOADED ' + specifier);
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
  assert.deepEqual(loadsLit([...others, '@codeforamerica/blueprint-core/web-components']), ['@codeforamerica/blueprint-core/web-components']);
});
