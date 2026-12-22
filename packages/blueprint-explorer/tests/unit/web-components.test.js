/**
 * The packages' web components on each context's Components tab
 * (src/web-components/build.js): each component from its package's Custom
 * Elements Manifest, and each story in Component Story Format with its code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { storiesIn, storyCode } from '../../src/lib/csf.js';
import { packagesWithComponents } from '../../src/lib/web-components.js';
import { build } from '../../src/web-components/build.js';

test('a story\'s args are merged over its file\'s, and it takes the file\'s render when it has none', () => {
  const render = () => 'rendered';
  const { component, stories } = storiesIn({
    default: { component: 'x-thing', args: { a: 1, b: 2 }, render },
    One: { args: { b: 3 } },
    Two: { name: 'Two of them', render: () => 'own' },
    notAStory: 'a string',
  });
  assert.equal(component, 'x-thing');
  assert.deepEqual(stories.map(({ exportName, story }) => [exportName, story.name, story.args, story.render()]),
    [['One', undefined, { a: 1, b: 3 }, 'rendered'], ['Two', 'Two of them', { a: 1, b: 2 }, 'own']]);
});

test('a list as an attribute is its items separated by spaces, as `class` is', () => {
  assert.equal(storyCode({ args: { many: ['x', 'y'], off: false } }, 'x-thing', [{ name: 'many-things', fieldName: 'many' }]), '<x-thing many-things="x y"></x-thing>');
});

test('a context\'s Components tab shows each of its package\'s components, and each story with its code', async () => {
  const docs = discover(buildDir).map(load);
  const packages = packagesWithComponents(docs);
  // Core ships the base the components extend, with none of its own to describe.
  assert.deepEqual(packages.map(({ name, manifest }) => [name, Boolean(manifest)]),
    [['@codeforamerica/blueprint-core', false], ['@codeforamerica/contracts-transcription', true]]);
  const contentDir = mkdtempSync(join(tmpdir(), 'explorer-components-'));
  const quiet = console.error; console.error = () => {};
  try { await build({ contentDir, docs, config: { name: 'Harness' }, packages, live: false }); } finally { console.error = quiet; }
  const page = readFileSync(join(contentDir, 'web-components', 'transcription.html'), 'utf8');
  for (const tag of ['transcription-conversation', 'transcription-controls', 'transcription-messages', 'transcription-profile', 'transcription-transcript']) {
    assert.match(page, new RegExp(`id="${tag}"`), tag);
  }
  // A story with args alone: the component's tag, each arg as the attribute the manifest maps it to.
  // A value from a step of the story's workflow, as the runtime expression that names it until the step runs.
  assert.match(page, /&lt;transcription-transcript transcript-id=&quot;\$steps\.start\.outputs\.id&quot;&gt;&lt;\/transcription-transcript&gt;/);
  // A story with a render: its template, its values in.
  assert.match(page, /&lt;transcription-profile profile-id=&quot;7a1e0c2d-0000-4000-8000-0000000000b3&quot;&gt;/);
  // A story's description, from Storybook's parameters.docs.description.story.
  assert.match(page, /class="story-about">[\s\S]{0,200}Another app starts a transcript and adds to it/);
  // A speakers list, as the attribute's space-separated tokens.
  assert.match(page, /speakers=&quot;staff client&quot;/);
  // Without the components to run, no story runs, and the page loads no mock.
  assert.doesNotMatch(page, /class="story-live"|mock\/mock\.js/);
  assert.equal(existsSync(join(contentDir, 'web-components', 'decision-support.html')), false, 'a context with no components has no tab');
});
