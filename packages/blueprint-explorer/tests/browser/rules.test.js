/**
 * A ruleset's page, in a browser: its inputs and outputs on the left, Try it
 * on the right, examples that evaluate when picked, a box that waits for
 * Evaluate once it's typed in, code that follows the box, and each output's
 * own graph.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { explorer } from './site.js';

/** The harness's rulesets: one with a single output, one with many. */
const ONE_OUTPUT = 'rules-docs/eligibility-expeditedSnap.html';
const MANY_OUTPUTS = 'rules-docs/intake-interviewFlags.html';

let site;

before(async () => { site = await explorer(); });

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

/** A rules page, evaluated on its first example. */
const openRules = async (path) => {
  const page = await site.open(path);
  await page.waitForFunction(() => document.querySelector('#eval-results-body')?.textContent !== 'Evaluating…');
  return page;
};

const result = (page) => page.locator('#eval-results-body').innerText();

test('the docs on the left have Inputs and Outputs, Try it on the right has its own heading and Result, and nothing turns Try it on', async () => {
  for (const path of [ONE_OUTPUT, MANY_OUTPUTS]) {
    const page = await openRules(path);
    assert.deepEqual(await page.locator('.rules-try .op-docs .op-h').allTextContents(), ['Inputs', 'Outputs'], `${path}: the docs' headings`);
    const side = page.locator('.rules-try .op-side');
    assert.equal(await side.locator('h3').allTextContents().then((all) => all.join()), 'Try it', `${path}: Try it's heading`);
    const headings = await side.locator('h4').allTextContents();
    assert.ok(headings.includes('Result'), `${path}: a Result heading`);
    assert.ok(!headings.includes('Inputs') && !headings.includes('Outputs'), `${path}: no second Inputs or Outputs heading`);
    assert.equal(await page.locator('input[type=checkbox], [role=switch]').count(), 0, `${path}: no Try it switch`);
    assert.equal(await page.getByRole('button', { name: /^Try it$/ }).count(), 0, `${path}: no Try it button`);
    await page.close();
  }
});

test('picking an example evaluates it at once; typing waits for Evaluate; bad JSON says so until an example is picked', async () => {
  const page = await openRules(ONE_OUTPUT);
  const pick = page.getByLabel('Example');
  const box = page.locator('#eval-inputs');
  const names = await pick.locator('option').allTextContents();
  assert.ok(names.length > 1, 'the ruleset has several examples');
  const first = await result(page);
  assert.match(first, /isExpeditedEligible/, 'the first example is evaluated on load');

  // The last example doesn't qualify, unlike the first.
  await pick.selectOption({ index: names.length - 1 });
  await page.waitForFunction((before) => document.querySelector('#eval-results-body').innerText !== before, first);
  assert.notEqual(await result(page), first, 'picking from the dropdown evaluates it');
  const last = await result(page);
  await page.getByRole('button', { name: '›' }).click();
  await page.waitForFunction((before) => document.querySelector('#eval-results-body').innerText !== before, last);
  assert.equal(await result(page), first, '› wraps to the first and evaluates it');
  await page.getByRole('button', { name: '‹' }).click();
  await page.waitForFunction((before) => document.querySelector('#eval-results-body').innerText !== before, first);
  assert.equal(await result(page), last, '‹ evaluates the one before');

  await box.fill(await box.inputValue() + ' ');
  assert.equal(await result(page), 'Press Evaluate to see the result.', 'typing clears the result');
  await page.getByRole('button', { name: 'Evaluate' }).click();
  assert.equal(await result(page), last, 'Evaluate works it out');

  await box.fill('{ not json');
  await page.getByRole('button', { name: 'Evaluate' }).click();
  const errors = page.locator('#eval-errors');
  assert.equal(await errors.isVisible(), true, 'an error shows');
  assert.match(await errors.textContent(), /^Invalid JSON/, 'saying the JSON is invalid');
  await pick.selectOption({ index: 0 });
  await page.waitForFunction(() => document.querySelector('#eval-results-body').innerText !== 'Press Evaluate to see the result.');
  assert.equal(await errors.isVisible(), false, 'picking an example clears the error');
  assert.equal(await result(page), first, 'and evaluates it');
  await page.close();
});

test('the code shows the whole inputs and follows the box, typed or picked', async () => {
  const page = await openRules(ONE_OUTPUT);
  const box = page.locator('#eval-inputs');
  const code = page.locator('.rules-try .code-samples pre');
  assert.ok((await code.textContent()).includes((await box.inputValue()).trim()), 'the inputs, in full');
  await page.getByLabel('Example').selectOption({ index: 1 });
  assert.ok((await code.textContent()).includes((await box.inputValue()).trim()), 'after picking an example');
  await box.fill(JSON.stringify({ household: { monthlyGrossIncome: 12345 } }, null, 2));
  assert.ok((await code.textContent()).includes((await box.inputValue()).trim()), 'after typing');
  await page.close();
});

test("each output's Show graph shows only what it reads, and Show all, there only then, brings the whole graph back", async () => {
  const page = await openRules(MANY_OUTPUTS);
  const shown = () => page.$$eval('.graph-viewport svg .sg-node', (nodes) => nodes.filter((node) => node.style.display !== 'none').map((node) => node.dataset.node));
  const all = page.locator('a.rules-view[href="#all-facts"]');
  const whole = await shown();
  assert.equal(await all.isVisible(), false, 'Show all is hidden while the whole graph shows');

  const output = page.locator('a.rules-view[href^="#output-"]').first();
  const name = decodeURIComponent((await output.getAttribute('href')).slice('#output-'.length));
  await output.click();
  await all.waitFor();
  const part = await shown();
  assert.ok(part.length < whole.length, 'fewer facts than the whole graph');
  assert.ok(part.includes(name), `including the output, ${name}`);

  await all.click();
  await all.waitFor({ state: 'hidden' });
  assert.deepEqual((await shown()).sort(), [...whole].sort(), 'Show all brings every fact back');
  await page.close();
});
