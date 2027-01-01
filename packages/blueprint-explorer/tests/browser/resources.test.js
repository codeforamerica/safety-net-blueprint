/**
 * A resource's page and a registry's, in a browser: the states of its
 * status, its calls, fields and events as rows that open and close, what an
 * action does, where its links go, the order of its fields, and what its
 * enum fields and responses show. What the page should show is read from
 * the harness's contracts, so the tests follow them.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import yaml from 'js-yaml';
import { buildDir, bundledDir, explorerDir } from '@codeforamerica/blueprint-harness/paths.js';
import { explorer } from './site.js';

const TRANSCRIPTION = 'packages/@codeforamerica/contracts-transcription';
const read = (dir, file) => yaml.load(readFileSync(join(dir, TRANSCRIPTION, file), 'utf8'));
const machine = read(buildDir, 'transcription-sessions-state-machine.yaml').machines.find((each) => each.object === 'Session');
const subjects = yaml.load(readFileSync(join(buildDir, 'domains/transcription/transcription-registry-transcript-subjects.yaml'), 'utf8'));
const contracts = [read(bundledDir, 'transcription-sessions-openapi.yaml'), read(bundledDir, 'transcription-transcripts-openapi.yaml')];

/** Every operation in the contracts, by its operationId. */
const operations = new Map(contracts.flatMap((doc) => Object.values(doc.paths).flatMap((ops) => Object.values(ops)))
  .filter((op) => op?.operationId).map((op) => [op.operationId, op]));

/** A schema's properties, its allOf parts' together. */
const propertiesOf = (schema) => Object.assign({}, schema.properties, ...(schema.allOf ?? []).map(propertiesOf));
const session = propertiesOf(contracts[0].components.schemas.Session);

/** Markdown as the page shows it: no backticks, single spaces. */
const plain = (text) => String(text ?? '').replace(/`/g, '').replace(/\s+/g, ' ').trim();

/** The order fields are listed in: id first, then by name, ignoring case. */
const fieldOrder = (a, b) => (a === 'id' ? 0 : 1) - (b === 'id' ? 0 : 1)
  || a.localeCompare(b, 'en', { sensitivity: 'base' }) || a.localeCompare(b);
const assertOrdered = (names, why) => assert.deepEqual(names, [...names].sort(fieldOrder), why);

const SESSIONS = 'api-reference/transcription-transcription-sessions.html';
const TRANSCRIPTS = 'api-reference/transcription-transcripts.html';
const REGISTRY = 'api-reference/transcription-transcript-subjects-registry.html';

let site;

before(async () => { site = await explorer(); });

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

const openPage = async (path) => {
  const page = await site.open(path);
  await page.waitForSelector('.resource');
  return page;
};

/** Wait for an element's text to be this, which a toggle sets a moment after the click; false if it never is. */
const becomes = (locator, text) => locator.evaluate((element, wanted) => new Promise((resolve) => {
  const until = performance.now() + 2000;
  const check = () => (element.textContent === wanted ? resolve(true) : performance.now() > until ? resolve(false) : requestAnimationFrame(check));
  check();
}), text);

/** Whether a row's own details element is open. */
const isOpen = (locator) => locator.evaluate((row) => (row.matches('details') ? row : row.querySelector(':scope > details')).open);

test("a resource's states are folded at the top, and open from there or from its status field", async () => {
  const page = await openPage(SESSIONS);
  const fold = page.locator('#states');
  const ids = machine.states.map((state) => state.id);
  assert.equal(await isOpen(fold), false, 'the states start folded');
  assert.equal(plain(await fold.locator(':scope > summary').textContent()).replace(/^\S+\s*/, ''), `States of its status: ${ids.join(', ')}`,
    "its one line names the status field and lists the machine's states");

  await fold.locator(':scope > summary').click();
  assert.equal(await isOpen(fold), true, 'a click opens it');
  assert.equal(await fold.locator('.field').count(), ids.length, 'a row for each state');

  await fold.locator(':scope > summary').click();
  const status = page.locator('#field-session\\.status');
  await status.locator('summary').click();
  await status.getByRole('link', { name: 'States', exact: true }).click();
  await page.waitForFunction(() => document.getElementById('states').open);
  await page.close();
});

test('each state opens to its whole description and its annotations, inside its own row', async () => {
  const page = await openPage(SESSIONS);
  await page.locator('#states > summary').click();
  const rows = page.locator('#states .field');
  assert.equal(await page.locator('#states > .annotations-section, #states > div > .annotations-section').count(), 0, 'no annotations outside the rows');
  for (const [i, state] of machine.states.entries()) {
    const row = rows.nth(i);
    assert.equal(await isOpen(row), false, `${state.id} starts folded`);
    await row.locator('summary').click();
    assert.equal(await isOpen(row), true, `${state.id} opens`);
    const text = plain(await row.innerText());
    assert.ok(text.includes(plain(state.description).split('. ').pop()), `${state.id}'s row shows the rest of its description`);
    assert.ok(await row.locator('.field-more .annotations-section').isVisible(), `${state.id}'s annotations are in its row`);
  }
  await page.close();
});

test('calls, fields and events are rows that start folded, and one click opens or closes one', async () => {
  const page = await openPage(SESSIONS);
  const groups = {
    calls: page.locator('#calls + .rows > .op-card'),
    fields: page.locator('#fields + .resource-fields > .field:has(> details)'),
    events: page.locator('#events + .rows > .op-card'),
  };
  for (const [name, rows] of Object.entries(groups)) {
    const count = await rows.count();
    assert.ok(count > 0, `the page has ${name}`);
    for (let i = 0; i < count; i++) assert.equal(await isOpen(rows.nth(i)), false, `${name}: none open on load`);
    const row = rows.first();
    const summary = row.locator(':scope > details > summary');
    const chevron = summary.locator('.chevron');
    assert.equal(await chevron.textContent(), '▶', `${name}: a folded row's arrow points right`);
    await summary.click();
    assert.equal(await isOpen(row), true, `${name}: one click opens a row`);
    assert.ok(await becomes(chevron, '▼'), `${name}: an open row's arrow points down`);
    await summary.click();
    assert.equal(await isOpen(row), false, `${name}: one more click closes it`);
    assert.ok(await becomes(chevron, '▶'), `${name}: and its arrow points right again`);
  }
  await page.close();
});

test('a link or a fold inside an open row does what it says without closing the row', async () => {
  const page = await openPage(SESSIONS);
  const start = page.locator('#op-post-sessions-sessionId-start');
  await start.locator(':scope > details > summary').click();
  await start.locator('.does-section details.more > summary').click();
  await start.locator('.does-section .hgroup > details > summary').first().click();
  assert.equal(await isOpen(start), true, "opening its steps and its internal steps leaves the call's row open");

  const list = page.locator('#op-get-sessions');
  await list.locator(':scope > details > summary').click();
  await list.locator('.responses-section a.schema-name').click();
  await page.waitForURL(/#fields$/);
  assert.equal(await isOpen(list), true, 'following a link to the fields leaves the row open');

  // A field's name in its row's line goes to its entry in the data dictionary.
  await page.locator('#field-session\\.status summary a').click();
  await page.waitForURL(/data-dictionaries\/transcription\.html#field-session\.status$/);
  await page.close();
});

test("an action's panel says what it does in a line, with its steps folded behind how many there are", async () => {
  const page = await openPage(SESSIONS);
  for (const action of machine.actions) {
    const card = page.locator(`#op-post-sessions-sessionId-${action.id}`);
    await card.locator(':scope > details > summary').click();
    const does = card.locator('.does-section');
    assert.ok(await does.locator('.does-line').first().isVisible(), `${action.id}: "What it does" has a summary line`);
    const steps = does.locator(':scope > details.more');
    const count = action.steps.length;
    assert.equal(await steps.locator(':scope > summary').textContent(), `${count} step${count === 1 ? '' : 's'}`, `${action.id}: the fold says how many steps the action has`);
    assert.equal(await isOpen(steps), false, `${action.id}: its steps start folded`);
    await steps.locator(':scope > summary').click();
    assert.ok(await steps.locator(':scope > ul.does').isVisible(), `${action.id}: a click shows the steps`);
    for (const group of await steps.locator('.hgroup > details').all()) {
      const behind = group.locator(':scope > ul > li.behind').first();
      const marker = group.locator(':scope > summary');
      const held = await group.locator(':scope > ul > li.behind').count();
      const shut = held === 1 ? '1 internal step' : `${held} internal steps`;
      const open = held === 1 ? 'Hide this step' : `Hide these ${held} steps`;
      assert.equal(await behind.isVisible(), false, `${action.id}: internal steps start folded`);
      assert.equal((await marker.innerText()).trim(), shut, `${action.id}: the marker says how many`);
      await marker.click();
      assert.equal(await behind.isVisible(), true, `${action.id}: their marker shows them`);
      assert.equal((await marker.innerText()).trim(), open, `${action.id}: and then says what clicking it does`);
      await marker.click();
      assert.equal(await behind.isVisible(), false, `${action.id}: and folds them again`);
      assert.equal((await marker.innerText()).trim(), shut, `${action.id}: saying how many again`);
    }
  }
  await page.close();
});

test('the events are one list, each saying who sends it and, when this resource receives it, what it does', async () => {
  const page = await openPage(SESSIONS);
  assert.equal(await page.locator('h2', { hasText: /^Events$/ }).count(), 1, 'one Events heading');
  for (const card of await page.locator('#events + .rows > .op-card').all()) {
    const id = await card.getAttribute('id');
    assert.ok(!(await card.locator(':scope > details > summary').textContent()).includes('via'), `${id}: its line says nothing about an adapter`);
    await card.locator(':scope > details > summary').click();
    const who = plain(await card.locator('p.who').textContent());
    assert.match(who, /^Sent by /, `${id}: it says who sends it`);
    if (/Received by this resource/.test(who)) assert.ok(await card.locator('.does-section').isVisible(), `${id}: a received event says what it does`);
  }
  await page.close();
});

test("an event's other receiver opens that page at the event's row, and Back returns", async () => {
  const page = await openPage(SESSIONS);
  const card = page.locator('#event-transcription\\.session\\.connected');
  await card.locator(':scope > details > summary').click();
  await card.locator('p.who').getByRole('link', { name: 'transcripts' }).click();
  await page.waitForURL(/transcription-transcripts\.html#event-transcription\.session\.connected$/);
  await page.waitForFunction(() => document.getElementById('event-transcription.session.connected')?.querySelector(':scope > details').open);
  await page.goBack();
  await page.waitForURL(/transcription-transcription-sessions\.html/);
  await page.close();
});

test("at 1000 pixels wide, a row's name and summary don't overlap, and a folded row is only its line", async () => {
  for (const path of [SESSIONS, TRANSCRIPTS]) {
    const page = await openPage(path);
    await page.setViewportSize({ width: 1000, height: 900 });
    const rows = await page.$$eval('.rows > .op-card', (cards) => cards.map((card) => {
      const summary = card.querySelector(':scope > details > summary');
      const name = summary.querySelector('.op-path').getBoundingClientRect();
      const said = summary.querySelector('.op-name')?.getBoundingClientRect();
      return { id: card.id, nameRight: name.right, saidLeft: said?.left ?? Infinity, overflow: summary.scrollWidth - summary.clientWidth,
        band: card.getBoundingClientRect().height - summary.getBoundingClientRect().height };
    }));
    for (const row of rows) {
      assert.ok(row.nameRight <= row.saidLeft, `${path} ${row.id}: its name ends before its summary starts`);
      assert.ok(row.overflow <= 0, `${path} ${row.id}: nothing runs past the row`);
      assert.ok(row.band <= 2, `${path} ${row.id}: folded, it leaves no empty band`);
    }
    await page.close();
  }
});

test('fields are listed id first, then by name, ignoring case: on the record, in a request body, nested, and in the data dictionary', async () => {
  const page = await openPage(SESSIONS);
  const names = (rows) => rows.evaluateAll((all) => all.map((row) => row.querySelector('.field-head a, .field-head span:not(.chevron):not(.ftype):not(.ftag)').textContent.trim()));
  const record = await names(page.locator('#fields + .resource-fields > .field'));
  assert.deepEqual([...record].sort(fieldOrder), Object.keys(session).sort(fieldOrder), "the record's fields are the contract's");
  assertOrdered(record, "the record's fields");
  assertOrdered(await names(page.locator('#op-post-sessions .request-body-section .body-fields > .field')), "the create call's request body");
  assertOrdered(await names(page.locator('#field-session\\.links .nested > .field')), 'fields inside a field');
  await page.close();

  const dictionary = await site.open('data-dictionaries/transcription.html');
  await dictionary.waitForSelector('.dict-section');
  for (const section of await dictionary.locator('.dict-section').all()) {
    const paths = await section.locator('.field-path').allTextContents();
    const parts = paths.map((path) => path.split('.').map((part) => part.replace(/\[\]$/, '')));
    for (let i = 1; i < parts.length; i++) {
      const [a, b] = [parts[i - 1], parts[i]];
      const at = a.findIndex((part, n) => part !== b[n]);
      const ok = at === -1 ? a.length <= b.length : at >= b.length ? false : fieldOrder(a[at], b[at]) < 0;
      assert.ok(ok, `in the data dictionary, ${paths[i - 1]} comes before ${paths[i]}`);
    }
  }
  await dictionary.close();
});

test("a field's row shows its first sentence, and opens to the rest", async () => {
  const page = await openPage(SESSIONS);
  const description = plain(session.subjectType.description);
  const row = page.locator('#field-session\\.subjectType');
  const first = plain(await row.locator('summary .fdesc').textContent());
  assert.ok(description.startsWith(first) && first.endsWith('.'), 'its line is the first sentence');
  await row.locator('summary').click();
  assert.equal(`${first} ${plain(await row.locator('.field-more > .fdesc').textContent())}`, description, 'opened, the rest follows');
  assert.ok(await row.locator('.values-table').isVisible(), 'and its values');
  await page.close();
});

test('every enum field lists its values a row each, with what each means: a state its description, a registry entry its own', async () => {
  const page = await openPage(SESSIONS);
  for (const field of await page.locator('.field:has(> details > summary .ftype)').all()) {
    const type = await field.locator(':scope > details > summary .ftype').textContent();
    if (!type.startsWith('enum')) continue;
    assert.ok(await field.locator(':scope > details > .field-more .values-table .value-row .value-chip').count() > 0, `${await field.getAttribute('id')}: its values, a row each`);
  }
  const values = async (id) => {
    const row = page.locator(`#${id.replace('.', '\\.')}`);
    await row.locator('summary').click();
    return Object.fromEntries(await row.locator('.value-row').evaluateAll((all) => all.map((each) => [each.querySelector('.value-chip').textContent, each.querySelector('span').textContent])));
  };
  const status = await values('field-session.status');
  assert.deepEqual(Object.keys(status), machine.states.map((state) => state.id), "status's values are the machine's states");
  for (const state of machine.states) assert.ok(status[state.id] && plain(state.description).startsWith(status[state.id]), `${state.id} says what the state means`);
  const kinds = await values('field-session.subjectType');
  assert.deepEqual(Object.keys(kinds).sort(), Object.keys(subjects.entries).sort(), "subjectType's values are the registry's entries");
  for (const [id, entry] of Object.entries(subjects.entries)) assert.equal(kinds[id], plain(entry.description), `${id} says what the entry means`);
  await page.close();
});

test("a field whose values a registry keeps links to the registry's page, and the data dictionary is in the menu", async () => {
  const page = await openPage(SESSIONS);
  await page.locator('#field-session\\.subjectType summary').click();
  await page.getByRole('link', { name: 'The transcript-subjects registry' }).click();
  await page.waitForURL(/transcription-transcript-subjects-registry\.html$/);
  assert.equal(await page.locator('h1').textContent(), 'Transcript Subjects');
  await page.locator('#sidebar').getByRole('link', { name: 'Data dictionary' }).filter({ visible: true }).first().click();
  await page.waitForURL(/data-dictionaries\/transcription\.html$/);
  await page.close();
});

test("each call's responses are a row per status the contract gives, a success naming what it returns, an example folded under it only when the contract has one", async () => {
  for (const path of [SESSIONS, TRANSCRIPTS]) {
    const page = await openPage(path);
    for (const card of await page.locator('#calls + .rows > .op-card[data-try-op]').all()) {
      const op = operations.get(await card.getAttribute('data-try-op'));
      if (!op) continue;
      const rows = card.locator('.responses-section .resp-list > .field');
      const statuses = await rows.locator('.resp-status').allTextContents();
      assert.deepEqual(statuses, Object.keys(op.responses), `${op.operationId}: a row per status`);
      for (const [i, status] of statuses.entries()) {
        const row = rows.nth(i);
        const media = op.responses[status].content?.['application/json'];
        const example = media && (media.example !== undefined || media.examples);
        assert.equal(await row.locator(':scope > details pre.resp-example').count(), example ? 1 : 0, `${op.operationId} ${status}: an example only when the contract gives one`);
        if (example) JSON.parse(await row.locator('pre.resp-example').textContent());
        if (status.startsWith('2') && media?.schema) {
          const line = plain(await row.locator('.fdesc').first().textContent());
          assert.match(line, /Returns (a list of )?\w+\.$/, `${op.operationId} ${status}: says what it returns`);
          const named = row.locator('a.schema-name');
          assert.match(await named.getAttribute('href'), /#fields$/, `${op.operationId} ${status}: the record links to its fields`);
          assert.ok(!(await named.textContent()).endsWith('List'), `${op.operationId} ${status}: a list's wrapper isn't the link`);
        }
      }
    }
    await page.close();
  }
});

test("a search's description is the contract's alone: no client's code inside it", async () => {
  const page = await openPage(SESSIONS);
  assert.equal(await page.locator('#op-get-sessions .params-section pre.code-block').count(), 0, 'the code is in the samples beside it');
  await page.close();
});

test('an adapter has no pages, and the steps that call it link nowhere', async () => {
  assert.deepEqual(readdirSync(join(explorerDir, 'api-reference')).filter((file) => file.includes('adapter')), [], 'no adapter pages');
  const page = await openPage(SESSIONS);
  assert.equal(await page.locator('a[href*="adapter"]').count(), 0, 'no link to one');
  const calls = page.locator('li', { hasText: /^Calls the adapter/ });
  assert.ok(await calls.count() > 0, 'the page has steps that call the adapter');
  for (const call of await calls.all()) assert.equal(await call.locator(':scope > a').count(), 0, 'a step calling the adapter has no link');
  await page.close();
});

test("a registry's page links to the fields that use it, and a link opens its field and marks it", async () => {
  const page = await openPage(REGISTRY);
  const about = page.locator('.api-about');
  assert.ok((await about.textContent()).includes('subjectType'), 'it names the field that takes its values');
  await about.getByRole('link', { name: 'transcription sessions' }).click();
  await page.waitForURL(/transcription-transcription-sessions\.html#field-session\.subjectType$/);
  const field = page.locator('#field-session\\.subjectType');
  await page.waitForFunction(() => document.getElementById('field-session.subjectType').querySelector('details').open);
  assert.ok(await field.evaluate((row) => row.matches(':target')), 'the field is the one marked');
  await page.close();
});

test("a registry's entries are a table, a row each in alphabetical order: its id, its description, and its other fields listed", async () => {
  const page = await openPage(REGISTRY);
  const table = page.locator('#entries + .resource-fields table');
  const rows = table.locator('tbody tr');
  assert.deepEqual(await rows.evaluateAll((all) => all.map((row) => row.id)), Object.keys(subjects.entries).sort().map((id) => `entry-${id}`), 'a row for each entry, in alphabetical order');
  assert.deepEqual((await table.locator('thead th').allInnerTexts()).map((name) => name.toLowerCase()), ['id', 'description', 'other fields']);
  for (const [id, entry] of Object.entries(subjects.entries)) {
    const [idCell, description, other] = await page.locator(`#entry-${id} td`).allInnerTexts();
    assert.equal(idCell.trim(), id);
    assert.ok(plain(description).includes(plain(entry.description)), `${id}: its description`);
    for (const [name, value] of Object.entries(entry).filter(([name]) => name !== 'description')) {
      assert.ok(plain(other).includes(`${name}: ${value}`), `${id}: its ${name}, labeled, with the others`);
    }
  }
  await page.close();
});

test("a registry's page has its calls, with its domain and type in the path and beside their names, filled in for Try it", async () => {
  const page = await openPage(REGISTRY);
  const paths = await page.locator('#calls + .rows .op-path').allInnerTexts();
  assert.deepEqual(paths.map((path) => path.replace(/\s+/g, '')), ['/registry/transcription/transcript-subjects', '/registry/transcription/transcript-subjects/{entryId}']);
  const filled = await page.locator('#calls + .rows .param[data-value]').evaluateAll((all) => all.map((param) => `${param.dataset.param}=${param.dataset.value}`));
  assert.deepEqual([...new Set(filled)].sort(), ['domain=transcription', 'type=transcript-subjects'], 'its domain and type, each with its value beside its name, for Try it');
  assert.deepEqual([...new Set(await page.locator('#calls + .rows .param[data-value] .param-value').evaluateAll((all) => all.map((value) => value.textContent.trim())))].sort(), ['transcript-subjects', 'transcription'], 'the values shown');
  await page.close();
});

test('an opened call shows all of its description, with no Show more', async () => {
  let checked = 0;
  for (const path of [SESSIONS, TRANSCRIPTS]) {
    const page = await openPage(path);
    const cards = page.locator('#calls + .rows > .op-card');
    for (let i = 0; i < await cards.count(); i++) {
      const card = cards.nth(i);
      await card.locator(':scope > details > summary').click();
      assert.equal(await card.locator('.op-desc details.more').count(), 0, `${path}: call ${i + 1} has no Show more`);
    }
    // A description of more than one paragraph shows its last paragraph too, once the call is open.
    for (const op of operations.values()) {
      const paragraphs = String(op.description ?? '').trim().split(/\n\s*\n/);
      if (paragraphs.length < 2) continue;
      const words = plain(paragraphs.at(-1)).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').slice(0, 40);
      const desc = page.locator('.op-desc', { hasText: words });
      if (await desc.count() === 0) continue;
      assert.equal(await desc.first().isVisible(), true, `${path}: ${op.operationId}'s last paragraph shows`);
      checked += 1;
    }
    await page.close();
  }
  assert.ok(checked > 0, 'some call has a description of more than one paragraph');
});

test('a call a guide makes lists In the guides the sections that make it, and each link opens its guide at that section', async () => {
  const { discover, load } = await import('@codeforamerica/blueprint-core');
  const { guideCalls, toursAbout } = await import('../../src/try-it/build.js');
  const docs = discover(buildDir).map(load);
  const calls = guideCalls(docs);
  // Only the guides the domain's guides page offers: one that calls it along the way, as part of another domain's story, isn't.
  const offered = new Set(toursAbout(docs, 'transcription').map((tour) => tour.path));
  let followed = 0;
  for (const path of [SESSIONS, TRANSCRIPTS]) {
    const page = await openPage(path);
    const cards = page.locator('#calls + .rows > .op-card');
    for (let i = 0; i < await cards.count(); i++) {
      const card = cards.nth(i);
      const id = await card.locator('.op-id').textContent();
      const names = await card.locator('.guides-section a').allTextContents();
      assert.deepEqual(names, (calls.get(id) ?? []).filter((call) => offered.has(call.tour)).map((call) => `${call.title}: ${call.name}`), `${path}: ${id}'s guide sections`);
    }
    // Each link opens its guide with that section in view, an other situation's fold opened.
    const links = await page.locator('.guides-section a').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
    // Each in its own tab, all at once: a guide takes a while to start.
    await Promise.all(links.map(async (href) => {
      const guide = await site.open(new URL(href, `http://x/${path}`).pathname.slice(1) + href.slice(href.indexOf('#')));
      await guide.waitForSelector('#stage .wfsec');
      const section = decodeURIComponent(href.match(/section=([^&]+)/)[1]);
      const target = guide.locator(`#fold-${section}, #wf-${section}`).filter({ visible: true }).first();
      await target.waitFor();
      assert.ok(await target.evaluate((node) => { const box = node.getBoundingClientRect(); return box.top >= -1 && box.top < innerHeight; }), `${href}: the section is in view`);
      await guide.close();
      followed += 1;
    }));
    await page.close();
  }
  assert.ok(followed > 0, 'some call is in a guide');
});
