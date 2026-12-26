/**
 * The Scenarios page: three files, each loaded with a classic <script>, so
 * the page works served over http(s) and opened from disk (`file://`), where
 * it cannot fetch or import a file beside it.
 *
 * What a browser does with the page's own module script cannot be checked
 * here — Node does not run it. What can be is that everything it reads is
 * defined by a classic script beside it, and that the contract set it boots
 * from runs.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createMockServer } from '@codeforamerica/blueprint-mock-server/server';
import { build } from '../../src/try-it/build.js';
import { buildMock } from '../../src/try-it/build-mock.js';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildBrowser } from '../../scripts/build-browser.js';
import { noticeProblems } from '../../../../scripts/third-party-notices.js';
import { SITE_BAR } from '../../src/lib/html.js';
import { buildDir, explorerDir } from '@codeforamerica/blueprint-harness/paths.js';

const here = dirname(fileURLToPath(import.meta.url));
const specDir = buildDir;

const configOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="page-config">([^<]*)<\/script>/)[1]);

const built = await (async () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'try-it-'));
  const config = {
    sections: { scenarios: { first: 'scenarios/framework-features.arazzo.yaml' } },
  };
  // The mock, which a portal's site has for every page that runs it, then the page.
  buildMock({ contentDir });
  build({ contentDir, docs: discover(specDir).map(load), config });
  const dir = join(contentDir, 'scenarios');
  return { dir, mockDir: join(contentDir, 'mock'), html: readFileSync(join(dir, 'index.html'), 'utf8') };
})();

test('the page loads the bundle as a classic script, before its own, and the contracts as its environment\'s', () => {
  const mock = built.html.indexOf('<script src="../mock/mock.js"></script>');
  const page = built.html.indexOf('<script type="module">');
  assert.ok(mock > 0, 'it is loaded with a classic <script src>');
  assert.ok(mock < page, 'and before the page reads it');
  assert.match(built.html, /await inEnvironment\(/, 'the contracts are the picked environment\'s, loaded when the page runs');
});

test('the page fetches and imports nothing beside it', () => {
  assert.doesNotMatch(built.html, /fetch\(['"`]\.\//);
  assert.doesNotMatch(built.html, /import\(['"`]\.\//);
});

test("each environment of the harness's portal defines a contract set the mock server boots from", async () => {
  // As a page loads them: environments.js, then the picked one's script.
  const page = { Response: class {} };
  page.globalThis = page;
  vm.runInNewContext(readFileSync(join(explorerDir, 'environments.js'), 'utf8'), page);
  const names = JSON.parse(JSON.stringify(page.BlueprintExplorer.environments)).map((environment) => environment.name);
  assert.deepEqual(names, ['dev-browser', 'dev-browser-hybrid', 'dev-localhost'], 'in the order its settings list them');
  for (const name of names) {
    vm.runInNewContext(readFileSync(join(explorerDir, 'environments', `${name}.js`), 'utf8'), page);
    const environment = page.BlueprintExplorer.loaded[name];
    assert.equal(environment.contracts.artifactVersion, 2, name);
    assert.match(environment.version, new RegExp(`^${name}:[0-9a-f]{16}$`), 'and the version records are saved against');
    const mock = await createMockServer({ contracts: environment.contracts });
    assert.ok(mock.routes.size > 0, `the mock serves routes from ${name}'s contracts`);
  }
});

test('mock/mock.js defines the BlueprintMock global', () => {
  assert.match(readFileSync(join(built.mockDir, 'mock.js'), 'utf8'), /^var BlueprintMock=/);
});

test("the page links each contract file to where it is in its package's repository, and opens on its first tour", () => {
  const { sourceLinks, ...rest } = configOf(built.html);
  assert.deepEqual(rest, { firstTour: 'scenarios/framework-features.arazzo.yaml', apiPages: {}, eventPages: {}, docsPages: {}, only: null });
  const repository = 'https://github.com/codeforamerica/safety-net-blueprint/blob/HEAD';
  assert.equal(sourceLinks['packages/@codeforamerica/blueprint-harness-intake/intake-state-machine.yaml'],
    `${repository}/packages/blueprint-harness/packages/intake/contracts/intake-state-machine.yaml`, "a package's file, in its own folder");
  assert.equal(sourceLinks['packages/@codeforamerica/blueprint-core/components/pagination.yaml'],
    `${repository}/packages/blueprint-core/base-contracts/components/pagination.yaml`, "the framework's, in its source folder");
  assert.ok(!Object.keys(sourceLinks).some((path) => path.startsWith('generated/')), 'and none for files generators added');
});

test("a context's page offers only the scenarios that call its APIs, opening on the first", () => {
  const { only, firstTour } = configOf(readFileSync(join(built.dir, 'transcription.html'), 'utf8'));
  assert.deepEqual(only, ['scenarios/transcription-chat.arazzo.yaml', 'scenarios/transcription.arazzo.yaml']);
  assert.equal(firstTour, only[0]);
  // The framework's tour only uses intake's API along the way (x-internal),
  // so intake has none.
  assert.ok(!existsSync(join(built.dir, 'intake.html')));
});

test("the page knows each operation's and each event's place in the API reference, when it was built, for steps to link to", () => {
  const contentDir = mkdtempSync(join(tmpdir(), 'try-it-'));
  mkdirSync(join(contentDir, 'api-reference'));
  build({ contentDir, docs: discover(specDir).map(load), config: {} });
  const { apiPages } = configOf(readFileSync(join(contentDir, 'scenarios', 'index.html'), 'utf8'));
  // Its resource's page, named for its domain and its tag.
  assert.equal(apiPages['transcription post /sessions/{sessionId}/start'], 'transcription-transcription-sessions');
  assert.equal(apiPages['transcription get /transcripts'], 'transcription-transcripts');
  // An event's row, on the page of the record it's about.
  const { eventPages } = configOf(readFileSync(join(contentDir, 'scenarios', 'index.html'), 'utf8'));
  assert.equal(eventPages['transcription.session.connected'], '../api-reference/transcription-transcription-sessions.html#event-transcription.session.connected');
});

test('the bundle carries the notices of every third-party package inside it', async () => {
  // Its own copy, so the dist/ bundle other tests read, built once by pretest,
  // isn't rewritten while they run.
  const dir = mkdtempSync(join(tmpdir(), 'try-it-bundle-'));
  try {
    const { packages } = await buildBrowser(join(dir, 'try-it-mock.js'));
    assert.deepEqual(noticeProblems(packages), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page has the bar across the top, as every other page does', () => {
  assert.ok(built.html.includes(`<body>\n${SITE_BAR}`));
});
