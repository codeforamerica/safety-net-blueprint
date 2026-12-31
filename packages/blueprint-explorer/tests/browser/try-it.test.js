/**
 * Try it on a resource's page, in a browser: every call's form ready to
 * send beside its docs, its parameters and body feeding the code samples,
 * Send answering from the mock in the page, and the Activity drawer opened
 * only when asked for.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { explorer } from './site.js';

const APPLICATIONS = 'api-reference/intake-applications.html';
const SESSIONS = 'api-reference/transcription-transcription-sessions.html';

let site;

before(async () => { site = await explorer(); });

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

/** A resource's page, with its rows drawn. */
const openPage = async (path) => {
  const page = await site.open(path);
  await page.waitForSelector('summary.op-row');
  return page;
};

/** Open a call's row by its name, and give back the row. */
const openCall = async (page, name) => {
  const summary = page.locator('summary.op-row', { hasText: name }).first();
  await summary.click();
  const row = summary.locator('xpath=..');
  await row.locator('.op-side button.send').waitFor();
  return row;
};

/** A call's row, told from an event's by its method. */
const METHOD = /^(GET|POST|PUT|PATCH|DELETE)$/;
const callRows = (page) => page.locator('summary.op-row').filter({ has: page.locator('span', { hasText: METHOD }) });
const eventRows = (page) => page.locator('summary.op-row').filter({ hasNot: page.locator('span', { hasText: METHOD }) });

/** A parameter's box in a call's form, by its name, as a screen reader finds it. */
const paramBox = (row, name) => row.locator('.try-params').getByLabel(name, { exact: true });

/** The code sample a call's form shows now. */
const shownCode = (row) => row.locator('.try-code pre:not([hidden])').first().textContent();

test("every call's form is ready to send, beside its docs, with no switch to turn it on, and events have none", async () => {
  const page = await openPage(SESSIONS);
  assert.equal(await page.getByRole('button', { name: /^(Try it|Done)$/ }).count(), 0, 'no Try it or Done button');
  const calls = callRows(page);
  const count = await calls.count();
  assert.ok(count > 0, 'the page has calls');
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  for (let i = 0; i < count; i++) {
    const summary = calls.nth(i);
    await summary.click();
    const row = summary.locator('xpath=..');
    const side = row.locator(':scope > .op-body > .op-side');
    assert.equal(await side.locator(':scope > :first-child').textContent(), 'Try it', `${await summary.innerText()}: starts with Try it`);
    assert.equal(await side.locator('button.send').isVisible(), true, 'Send is there, ready');
    const docs = await row.locator(':scope > .op-body > .op-docs').boundingBox();
    const form = await side.boundingBox();
    assert.ok(docs.x < form.x, 'the docs are on the left and the form on the right');
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "opening calls doesn't widen the page");
  const events = eventRows(page);
  assert.ok(await events.count() > 0, 'the page has events');
  await events.first().click();
  assert.equal(await events.first().locator('xpath=..').locator('.try-h').count(), 0, 'an event has no Try it');
  await page.close();
});

test("a call's parameters: its path's, and who's calling as headers, all feeding curl", async () => {
  const page = await openPage(SESSIONS);
  const row = await openCall(page, '/sessions/{sessionId}/start');
  const params = row.locator('.try-params');
  assert.equal(await paramBox(row, 'sessionId').count(), 1, 'a box for the path parameter');
  assert.equal(await params.locator('input[aria-label="X-Caller-Id"]').getAttribute('type'), 'text', 'X-Caller-Id is a text box');
  assert.equal(await params.locator('select[aria-label="X-Caller-Roles"]').count(), 1, 'X-Caller-Roles is a dropdown');
  assert.equal(await page.getByText('Calling as').count(), 0, 'no "Calling as"');
  await params.locator('input[aria-label="X-Caller-Id"]').fill('caller-under-test');
  assert.match(await shownCode(row), /X-Caller-Id: caller-under-test/, 'curl follows the caller box');
  await paramBox(row, 'sessionId').fill('session-under-test');
  assert.match(await shownCode(row), /session-under-test/, 'curl follows the path parameter');
  await page.close();
});

test("a create call's body starts from an example, feeds curl and TypeScript as it's edited, and turns red when it isn't JSON", async () => {
  const page = await openPage(APPLICATIONS);
  const row = await openCall(page, 'Create an application');
  const body = row.getByLabel('Body');
  const start = JSON.parse(await body.inputValue());
  assert.ok(Object.keys(start).length > 0, 'the body is filled from an example');

  const edited = JSON.stringify({ ...start, countyCode: 'county-under-test' }, null, 2);
  await body.fill(edited);
  assert.match(await shownCode(row), /county-under-test/, 'curl shows the edit at once');
  await row.getByRole('button', { name: 'TypeScript' }).click();
  assert.match(await shownCode(row), /county-under-test/, 'TypeScript shows the edit at once');
  await row.getByRole('button', { name: 'curl' }).click();

  await body.fill('{ not json');
  assert.equal(await body.evaluate((box) => box.classList.contains('invalid')), true, 'marked invalid');
  assert.equal(await body.evaluate((box) => getComputedStyle(box).borderTopColor), 'rgb(180, 35, 24)', 'with a red border');
  await body.fill(edited);
  assert.equal(await body.evaluate((box) => box.classList.contains('invalid')), false, 'and back to normal once it is JSON again');
  await page.close();
});

test('with several examples, the dropdown and its arrows step through them and refill the body', async () => {
  const page = await openPage(APPLICATIONS);
  const row = await openCall(page, 'Create an application');
  const pick = row.getByLabel('Example');
  const body = row.getByLabel('Body');
  const names = await pick.locator('option').allTextContents();
  assert.ok(names.length > 1, 'the call has several examples');
  const first = await body.inputValue();
  await row.getByRole('button', { name: '›' }).click();
  const picked = () => pick.locator('option:checked').textContent();
  assert.equal(await picked(), names[1], '› picks the next');
  const second = await body.inputValue();
  assert.notEqual(second, first, 'and refills the body');
  await row.getByRole('button', { name: '‹' }).click();
  assert.equal(await picked(), names[0], '‹ goes back');
  assert.equal(await body.inputValue(), first, 'with its body');
  await pick.selectOption(names[1]);
  assert.equal(await body.inputValue(), second, 'picking from the dropdown refills it too');
  await page.close();
});

test("Send on a create call answers 201, since the starting body leaves out the fields the server sets, and sends what's in the box", async () => {
  const page = await openPage(APPLICATIONS);
  await page.setViewportSize({ width: 1440, height: 900 });
  const row = await openCall(page, 'Create an application');
  const readOnly = await row.locator('.request-body-section .field').filter({ has: page.locator('.ftag', { hasText: 'read-only' }) })
    .locator('.field-head > a').allTextContents();
  assert.ok(readOnly.length > 0, 'the create body has read-only fields');
  const body = row.getByLabel('Body');
  const start = JSON.parse(await body.inputValue());
  for (const name of readOnly) assert.equal(name in start, false, `the starting body leaves out ${name}`);

  // An edit the contract allows, to see that the box is what's sent.
  const channel = start.channel === 'phone' ? 'mail' : 'phone';
  await body.fill(JSON.stringify({ ...start, channel }, null, 2));
  await row.locator('button.send').click();
  const line = row.locator('.sent-line');
  await line.waitFor();
  assert.match(await line.innerText(), /^Sent · 201 · \d+ ms · .*See (it|them) in Activity$/, 'a status line with the status, the time and a link to Activity');
  const height = await line.evaluate((node) => node.getBoundingClientRect().height);
  const lineHeight = await line.evaluate((node) => parseFloat(getComputedStyle(node).lineHeight) || parseFloat(getComputedStyle(node).fontSize) * 1.6);
  assert.ok(height < lineHeight * 1.5, 'on one line at 1440px');
  const responses = row.locator('.op-side > .responses-section');
  assert.equal(await responses.locator(':scope > .op-h + .sent-answer').count(), 1, 'above the documented responses');

  const response = row.locator('.sent-response');
  assert.equal(await response.count(), 1, 'one box for the response');
  assert.ok(await response.locator('.sent-headers').count() === 1 && await response.locator('pre.sent-body').count() === 1, 'its headers, then its body');
  assert.equal(JSON.parse(await response.locator('pre.sent-body').textContent()).channel, channel, "what's in the box is what was sent");
  const style = await response.locator('pre.sent-body').evaluate((node) => { const css = getComputedStyle(node); return [css.whiteSpace, css.overflowX]; });
  assert.equal(style[0], 'pre', "long lines don't wrap");
  assert.ok(['auto', 'scroll'].includes(style[1]), 'they scroll');
  await page.close();
});

test("a record Try it creates is there on the next page, going there from the menu and back", async () => {
  const page = await openPage('api-reference/transcription-transcripts.html');
  const create = await openCall(page, 'Start a transcript');
  await create.locator('button.send').click();
  await create.locator('.sent-line').waitFor();
  const id = JSON.parse(await create.locator('pre.sent-body').textContent()).id;
  for (const round of [1, 2]) {
    await page.locator('a', { hasText: /^Transcript entries$/ }).first().click();
    await page.waitForSelector('summary.op-row');
    await page.waitForFunction(() => document.documentElement.dataset.tryIt === 'on');
    // The second time, the page reopens the call it sent last.
    const summary = page.locator('summary.op-row', { hasText: "List a transcript's entries" }).first();
    if (!(await summary.evaluate((el) => el.parentElement.open))) await summary.click();
    const list = summary.locator('xpath=..');
    await list.getByLabel('transcriptId').fill(id);
    await list.locator('button.send').click();
    await list.locator('.sent-line').waitFor();
    assert.match(await list.locator('.sent-line').innerText(), /^Sent · 200/, `the transcript is there (${round})`);
    await page.locator('a', { hasText: /^Transcripts$/ }).first().click();
    await page.waitForSelector('summary.op-row');
    await page.waitForFunction(() => document.documentElement.dataset.tryIt === 'on');
  }
  await page.close();
});

test('Activity opens only from its link, with the send marked but folded, as a drawer over the page that closes three ways', async () => {
  const page = await openPage(APPLICATIONS);
  const row = await openCall(page, 'Create an application');
  await row.locator('button.send').click();
  await row.locator('.sent-line').waitFor();
  const drawer = page.locator('#mock-panel');
  assert.equal(await drawer.evaluate((node) => node.classList.contains('open')).catch(() => false), false, "Send doesn't open Activity");

  const width = await page.locator('main').evaluate((node) => node.getBoundingClientRect().width);
  const close = { x: () => page.locator('#mock-panel button.mp-close').click(), tab: () => page.locator('#mock-panel-hide').click(), escape: () => page.keyboard.press('Escape') };
  for (const [how, closeIt] of Object.entries(close)) {
    await row.getByRole('link', { name: /See (it|them) in Activity/ }).click();
    await page.locator('#mock-panel.open details.mp-picked').waitFor();
    assert.equal(await page.locator('#mock-panel details.mp-picked').evaluate((entry) => entry.open), false, 'the send is marked, not opened');
    assert.equal(await page.locator('main').evaluate((node) => node.getBoundingClientRect().width), width, "the drawer doesn't change the page's width");
    await closeIt();
    assert.equal(await drawer.evaluate((node) => node.classList.contains('open')), false, `it closes with ${how}`);
  }
  await page.close();
});

test("Copy copies the code as it's shown, edits included", async () => {
  const page = await openPage(APPLICATIONS);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const row = await openCall(page, 'Create an application');
  const body = row.getByLabel('Body');
  await body.fill(JSON.stringify({ ...JSON.parse(await body.inputValue()), countyCode: 'county-under-test' }, null, 2));
  for (const tab of ['curl', 'TypeScript']) {
    await row.getByRole('button', { name: tab, exact: true }).click();
    await row.getByRole('button', { name: 'Copy' }).click();
    await row.getByRole('button', { name: 'Copied' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await shownCode(row), `${tab}: the clipboard holds what's shown`);
    await row.getByRole('button', { name: 'Copy' }).waitFor();
  }
  await page.close();
});

test("What ran's link in Activity goes to the API reference in the same tab", async () => {
  const page = await openPage(SESSIONS);
  const row = await openCall(page, 'Create a transcription session');
  await row.locator('button.send').click();
  await row.locator('.sent-line').waitFor();
  await row.getByRole('link', { name: /See (it|them) in Activity/ }).click();
  const entry = page.locator('#mock-panel details.mp-picked');
  await entry.locator(':scope > summary').click();
  const ran = entry.locator('details.ran').first();
  await ran.locator(':scope > summary').click();
  const link = ran.locator('a.ran-whole');
  assert.equal(await link.getAttribute('target'), null, 'no new tab');
  await link.click();
  await page.waitForURL(/#fields$/);
  assert.equal(page.context().pages().length, 1, 'still one tab');
  await page.close();
});
