/**
 * A portal (src/portal.js): the build's site, with each release's
 * environment and the list of them, in the order given; refusing a release
 * of another build, or portal settings that don't fit.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import yaml from 'js-yaml';
import { buildPortal } from '../../src/portal.js';
import { buildDir, releasesDir } from '@codeforamerica/blueprint-harness/paths.js';

const release = (name) => join(releasesDir, name);
const quiet = async (fn) => {
  const log = console.error; console.error = () => {};
  try { return await fn(); } finally { console.error = log; }
};

test("the build's site, with each release's environment, in the order given, the first the default", async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-')), 'portal');
  const names = await quiet(() => buildPortal({ build: buildDir, releases: [release('dev-localhost'), release('dev-browser')], out }));
  assert.deepEqual(names, ['dev-localhost', 'dev-browser']);
  assert.ok(existsSync(join(out, 'index.html')), 'the site');
  const page = { Response: class {} };
  page.globalThis = page;
  vm.runInNewContext(readFileSync(join(out, 'environments.js'), 'utf8'), page);
  assert.deepEqual(JSON.parse(JSON.stringify(page.BlueprintExplorer.environments)), [
    // Each one's portal settings give it a notice.
    { name: 'dev-localhost', notice: { type: 'info', label: 'This machine', html: 'Calls go to a server on this machine at localhost:1080, such as the mock server (npm run mock:start).' } },
    { name: 'dev-browser', notice: { type: 'warning', label: 'Sandbox', html: 'Fictional data only. Calls go to a mock in your browser, not a real server.' } },
  ]);
  vm.runInNewContext(readFileSync(join(out, 'environments/dev-localhost.js'), 'utf8'), page);
  assert.equal(page.BlueprintExplorer.loaded['dev-localhost'].routing.type, 'env', 'mock: false, from its portal settings');
  assert.equal(existsSync(join(out, 'sign-in-return.html')), false, 'no environment signs in');
});

test("a doc's link to a scenario's file opens its guide, on its domain's page", async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-')), 'portal');
  await quiet(() => buildPortal({ build: buildDir, releases: [release('dev-browser')], out }));
  const doc = readFileSync(join(out, 'docs', 'contracts-transcription', 'transcription.html'), 'utf8');
  const guide = `../../scenarios/transcription.html#tour=${encodeURIComponent('packages/@codeforamerica/contracts-transcription/scenarios/transcription.arazzo.yaml')}`;
  assert.ok(doc.includes(`href="${guide}"`), 'the guide, in the site');
  assert.doesNotMatch(doc, /href="https:[^"]*\.arazzo\.yaml"/, 'not the file in its repository');
});

test("a request body lists the fields a schema writes beside its allOf, and an event's fields once", async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-')), 'portal');
  await quiet(() => buildPortal({ build: buildDir, releases: [release('dev-browser')], out }));
  // The body of one operation, from its id to the next operation's card.
  const bodyOf = (page, operationId) => {
    const html = readFileSync(join(out, 'api-reference', page), 'utf8');
    const at = html.indexOf(`>${operationId}</code>`);
    const end = html.indexOf('class="content-item op-card', at);
    const card = html.slice(at, end === -1 ? undefined : end);
    return card.slice(card.indexOf('Body'), card.indexOf('code-samples') === -1 ? undefined : card.indexOf('code-samples'));
  };
  // A line's fields are written beside the allOf that adds its id.
  const entry = bodyOf('transcription-transcript-entries.html', 'addTranscriptEntry');
  for (const field of ['startedAt', 'endedAt', 'text', 'speaker', 'cause']) assert.match(entry, new RegExp(`#field-[^"]*"[^>]*>${field}<`), `${field}, written beside the allOf`);
  const event = bodyOf('platform-events.html', 'publishEvent');
  assert.equal(event.match(/#field-[^"]*"[^>]*>causationid</g)?.length, 1, 'causationid, once');
  assert.doesNotMatch(event, /state machine authors|value expression/i, 'nothing about writing state machines');
});

test('an environment whose portal settings name an OAuth client brings the page the popup returns to', async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-')), 'portal');
  await quiet(() => buildPortal({ build: buildDir, releases: [release('dev-browser-hybrid')], out }));
  assert.ok(existsSync(join(out, 'sign-in-return.html')));
});

test("the page the popup returns to hands the provider's answer only to the site's own pages", async () => {
  const out = join(mkdtempSync(join(tmpdir(), 'portal-')), 'portal');
  await quiet(() => buildPortal({ build: buildDir, releases: [release('dev-browser-hybrid')], out }));
  const script = readFileSync(join(out, 'sign-in-return.html'), 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  const sent = [];
  // Opened by any page: it sends only to its own origin, which postMessage's '/' means.
  vm.runInNewContext(script, {
    location: { hash: '#code=secret', search: '' },
    window: { opener: { postMessage: (message, target) => sent.push({ message, target }) }, close() {} },
  });
  assert.deepEqual(sent.map(({ target }) => target), ['/']);
});

test("a release of another build is refused, since its contracts aren't the site's", async () => {
  const other = join(mkdtempSync(join(tmpdir(), 'portal-')), 'dev-localhost');
  cpSync(release('dev-localhost'), other, { recursive: true });
  const manifest = join(other, '.blueprint/manifest.yaml');
  writeFileSync(manifest, yaml.dump({ ...yaml.load(readFileSync(manifest, 'utf8')), build: 'sha256:0' }));
  await assert.rejects(buildPortal({ build: buildDir, releases: [other], out: join(tmpdir(), 'never') }), /released from another build/);
});

test("portal settings that don't match portal-settings.yaml are refused, naming the file", async () => {
  const other = join(mkdtempSync(join(tmpdir(), 'portal-')), 'dev-localhost');
  cpSync(release('dev-localhost'), other, { recursive: true });
  writeFileSync(join(other, 'config/portal.yaml'), 'mock: sometimes\n');
  await assert.rejects(buildPortal({ build: buildDir, releases: [other], out: join(tmpdir(), 'never') }), /portal\.yaml doesn't match portal-settings\.yaml/);
});

test('a build without the explorer has no site to put together', async () => {
  await assert.rejects(buildPortal({ build: release('dev-localhost'), releases: [release('dev-localhost')], out: join(tmpdir(), 'never') }), /has no Explorer site/);
});

test('--help names every portal setting, the notice too', async () => {
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const bin = fileURLToPath(new URL('../../bin/portal.js', import.meta.url));
  const { status, stdout } = spawnSync(process.execPath, [bin, '--help'], { encoding: 'utf8' });
  assert.equal(status, 0);
  assert.match(stdout, /OAuth client/);
  assert.match(stdout, /notice/);
});
