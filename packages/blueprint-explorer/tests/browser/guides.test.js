/**
 * A guide's internal steps, in a browser: folded where they come, opened
 * one group at a time or all at once, and each section's step count saying
 * how many of its internal steps are folded away at that moment.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { explorer } from './site.js';

let site;
let guides;

before(async () => {
  site = await explorer();
  const home = await site.open('index.html');
  guides = await home.$$eval('a[href*="#tour="]', (links) => [...new Set(links.map((link) => link.getAttribute('href')))]);
  await home.close();
});

after(async () => {
  await site.close();
  assert.deepEqual(site.errors, [], 'no page had an error');
});

/** Each section of the guide: its count's text, how many steps it holds, and its groups of internal steps. */
const sections = (page) => page.$$eval('#stage .count[data-steps]', (counts) => counts.map((count) => {
  const section = count.closest('.wfsec, details.flow-fold');
  return {
    text: count.textContent,
    steps: section.querySelectorAll('.panel.step').length,
    groups: [...section.querySelectorAll('.hgroup')].map((group) => ({
      steps: group.querySelectorAll('.panel.step').length,
      open: group.classList.contains('open'),
    })),
  };
}));

/** What a section's count should say, from what the page shows. */
const expected = ({ steps, groups }) => {
  const hidden = groups.filter((group) => !group.open).reduce((sum, group) => sum + group.steps, 0);
  return `${steps} step${steps === 1 ? '' : 's'}${hidden ? ` (${hidden} internal hidden)` : ''}`;
};

/** Open a guide with the mock started and its steps drawn. */
const openGuide = async (href) => {
  const page = await site.open(href);
  await page.waitForSelector('#stage .wfsec');
  return page;
};

const assertCounts = (found, why) => {
  for (const section of found) assert.equal(section.text, expected(section), why);
};

test('the harness has guides with internal steps to check', async () => {
  assert.ok(guides.length > 0, 'the home page links to guides');
  const page = await openGuide(guides.find((href) => href.includes('transcription.arazzo')));
  assert.ok((await page.$$('#stage .hgroup')).length > 0, 'the spoken conversation guide has internal steps');
  assert.ok((await sections(page)).length > 0, 'its sections have step counts');
  await page.close();
});

test("each section's count says how many of its internal steps are hidden, and changes as they open and close", async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    if ((await page.$$('#stage .hgroup')).length === 0) { await page.close(); continue; }

    const start = await sections(page);
    assert.ok(start.length > 0, `${href}: its sections have step counts`);
    for (const section of start) assert.ok(section.groups.every((group) => !group.open), `${href}: internal steps start folded`);
    assert.equal(await page.locator('#stage .hgroup .hsteps').first().isVisible(), false, `${href}: a folded group's steps don't show`);
    assertCounts(start, `${href}: on load`);

    // One group opened by its own marker: only its steps show, and only its section's count changes.
    // The other situations are opened first, since a guide's internal steps may all be in one of them.
    const closed = page.locator('#stage details.flow-fold:not([open]) > summary');
    while (await closed.count() > 0) await closed.first().click();
    const marker = page.locator('#stage .hgroup > button.hidden-steps').filter({ visible: true }).first();
    await marker.click();
    assert.equal(await marker.locator('xpath=following-sibling::div[contains(@class, "hsteps")]').isVisible(), true, `${href}: the opened group's steps show`);
    const one = await sections(page);
    assert.equal(await page.locator('#stage .hgroup.open').count(), 1, `${href}: only that group opens`);
    assertCounts(one, `${href}: after opening one group`);
    await marker.click();
    assert.equal(await page.locator('#stage .hgroup.open').count(), 0, `${href}: and it folds again`);

    // Show internal steps: every group opens, and no count says any are hidden.
    const box = page.getByLabel('Show internal steps');
    await box.check();
    const all = await sections(page);
    assert.ok(all.every((section) => section.groups.every((group) => group.open)), `${href}: every group opens`);
    assert.ok(all.every((section) => !section.text.includes('hidden')), `${href}: no count says hidden`);
    assertCounts(all, `${href}: all shown`);

    // And unchecked, back to where it started.
    await box.uncheck();
    assert.deepEqual((await sections(page)).map((section) => section.text), start.map((section) => section.text), `${href}: unchecked`);
    await page.close();
  }
});

test('the counts and the checkbox stay as they were after a step runs', async () => {
  const page = await openGuide(guides.find((href) => href.includes('transcription.arazzo')));
  await page.getByLabel('Show internal steps').check();
  await page.getByRole('button', { name: 'Run this step' }).filter({ visible: true }).first().click();
  await page.locator('#stage .panel.step.passed').first().waitFor();
  assert.equal(await page.getByLabel('Show internal steps').isChecked(), true, 'still checked');
  const found = await sections(page);
  assert.ok(found.every((section) => section.groups.every((group) => group.open)), 'every group still open');
  assertCounts(found, 'after a step runs');
  await page.close();
});

/** The spoken conversation guide: the harness's guide with a main path, other situations and internal steps. */
const spoken = () => guides.find((href) => href.includes('transcription.arazzo'));

/** The text of a section heading, without its step count. */
const headingName = (heading) => heading.firstChild.textContent.trim();

test("a group's marker opens only its own steps, turning from + N internal steps to − Hide these N steps, and folds them again", async () => {
  const page = await openGuide(spoken());
  const groups = page.locator('#stage .hgroup');
  const group = groups.filter({ visible: true }).first();
  const marker = group.locator('> button.hidden-steps');
  const sign = () => marker.evaluate((button) => getComputedStyle(button, '::before').content);
  const steps = Number(await group.getAttribute('data-steps'));
  const shut = steps === 1 ? '1 internal step' : `${steps} internal steps`;
  const open = steps === 1 ? 'Hide this step' : `Hide these ${steps} steps`;
  assert.equal(await sign(), '"+ "', 'a folded group is marked +');
  assert.equal((await marker.innerText()).trim(), shut, 'a folded group says how many steps it holds');
  await marker.click();
  assert.equal(await group.locator('.hsteps').isVisible(), true, 'its steps show');
  assert.equal(await sign(), '"− "', 'an open group is marked −');
  assert.equal((await marker.innerText()).trim(), open, 'an open group says what clicking it does');
  assert.equal(await page.getByRole('button', { name: open }).count() > 0, true, 'and is named that for a screen reader');
  assert.equal(await page.locator('#stage .hgroup.open').count(), 1, 'no other group opens');
  await marker.click();
  assert.equal(await group.locator('.hsteps').isVisible(), false, 'its steps fold again');
  assert.equal(await sign(), '"+ "', 'and it is marked + again');
  assert.equal((await marker.innerText()).trim(), shut, 'and says how many steps it holds again');
  await page.close();
});

test('the bar with Run all, Start over and Show internal steps stays at the top while scrolling', async () => {
  const page = await openGuide(spoken());
  const bar = page.locator('#stage .toolbar');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const box = await bar.boundingBox();
  assert.ok(await page.evaluate(() => window.scrollY) > 0, 'the page scrolled');
  assert.ok(box && Math.abs(box.y) < 2, `the bar is at the top of the window, not at ${box?.y}`);
  for (const name of ['Run all', 'Start over']) assert.equal(await bar.getByRole('button', { name }).isVisible(), true, `${name} is there`);
  assert.equal(await bar.getByLabel('Show internal steps').isVisible(), true, 'the checkbox is there');
  await page.close();
});

test('only internal steps are folded away: calls and events show, and every main-path section shows a step', async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    const steps = await page.$$eval('#stage .panel.step', (panels) => panels.map((panel) => ({
      internal: panel.classList.contains('behind'), folded: Boolean(panel.closest('.hgroup')),
    })));
    assert.ok(steps.length > 0, `${href}: has steps`);
    for (const step of steps) assert.equal(step.folded, step.internal, `${href}: a step is folded away exactly when it is internal`);
    const shown = await page.$$eval('#stage > .wfsec', (sections) => sections.map((section) => ({
      name: section.querySelector('h2').firstChild.textContent,
      shown: [...section.querySelectorAll('.panel.step')].filter((panel) => panel.offsetParent).length,
    })));
    for (const section of shown) assert.ok(section.shown > 0, `${href}: "${section.name}" shows at least one step`);
    await page.close();
  }
});

test('Run all runs the main path and every step of it passes, and leaves the other situations alone', async () => {
  const page = await openGuide(spoken());
  const all = page.getByRole('button', { name: 'Run all' });
  await all.click();
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('#stage .toolbar button')].find((b) => b.textContent === 'Run all');
    return button && !button.disabled;
  });
  const main = await page.$$eval('#stage > .wfsec .panel.step', (panels) => panels.map((panel) => ({ id: panel.id, state: panel.classList.contains('passed') ? 'passed' : panel.classList.contains('failed') ? 'failed' : 'not run' })));
  assert.ok(main.length > 0, 'the main path has steps');
  for (const step of main) assert.equal(step.state, 'passed', `${step.id} passed`);
  assert.equal(await page.locator('#stage details.flow-fold .panel.step.passed, #stage details.flow-fold .panel.step.failed').count(), 0, 'no other situation ran');
  await page.close();
});

test('Run this step runs the steps before it first, shows what came back, and runs nothing after it', async () => {
  const page = await openGuide(spoken());
  await page.getByLabel('Show internal steps').check();
  const ids = await page.$$eval('#stage > .wfsec .panel.step', (panels) => panels.map((panel) => panel.id));
  const third = page.locator(`[id="${ids[2]}"]`);
  await third.getByRole('button', { name: 'Run this step' }).click();
  await page.locator(`[id="${ids[2]}"].passed`).waitFor();
  for (const id of ids.slice(0, 3)) assert.equal(await page.locator(`[id="${id}"]`).evaluate((panel) => panel.classList.contains('passed')), true, `${id}, at or before the step, ran and passed`);
  assert.ok(await page.locator(`[id="${ids[2]}"] pre .label`).count() > 0, 'the step shows what it sent or got back');
  for (const id of ids.slice(3)) assert.equal(await page.locator(`[id="${id}"]`).evaluate((panel) => /passed|failed/.test(panel.className)), false, `${id}, after the step, did not run`);
  await page.close();
});

test('Start over clears what ran and goes back to the first step', async () => {
  const page = await openGuide(spoken());
  await page.getByRole('button', { name: 'Run this step' }).filter({ visible: true }).first().click();
  await page.locator('#stage .panel.step.passed').first().waitFor();
  await page.getByRole('button', { name: 'Start over' }).click();
  await page.waitForFunction(() => document.querySelectorAll('#stage .panel.step.passed, #stage .panel.step.failed').length === 0);
  const first = page.locator('#stage > .wfsec .panel.step').first();
  assert.equal(await first.getByRole('button', { name: 'Run this step' }).isVisible(), true, 'the first step can be run again');
  await page.close();
});

test('the only buttons that run anything are Run all, Start over and each step\'s Run this step', async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    const buttons = await page.$$eval('#stage button:not(.hidden-steps)', (all) => [...new Set(all.map((button) => button.textContent))]);
    assert.deepEqual(buttons.filter((text) => !['Run all', 'Start over', 'Run this step'].includes(text)), [], `${href}: no other buttons`);
    assert.equal(await page.locator('#stage .wfsec .toolbar, #stage .wfsec button:text-is("Run all")').count(), 0, `${href}: no section has a run button of its own`);
    await page.close();
  }
});

test('the other situations are folded under the main path, and one that needs another says so', async () => {
  const page = await openGuide(spoken());
  const layout = await page.$$eval('#stage > *', (children) => children.map((child) => (
    child.matches('h2.situations-h') ? 'heading' : child.matches('details.flow-fold') && child.querySelector('.wfsec') ? (child.open ? 'open' : 'folded')
      : child.matches('.wfsec') ? 'main' : 'other')).filter((kind) => kind !== 'other'));
  const heading = layout.indexOf('heading');
  assert.ok(heading > 0, 'an Other situations heading comes after the main path');
  assert.ok(layout.slice(0, heading).every((kind) => kind === 'main'), 'the main path comes first');
  assert.ok(layout.slice(heading + 1).length > 0 && layout.slice(heading + 1).every((kind) => kind === 'folded'), 'every other situation is folded below');
  const names = await page.$$eval('#stage h2[id^="wf-"]', (headings) => headings.map((h) => h.firstChild.textContent.trim()));
  const firsts = await page.$$eval('#stage details.flow-fold p.small.muted', (lines) => lines.map((line) => line.textContent));
  assert.ok(firsts.length > 0, 'a situation that needs another first says so');
  for (const line of firsts) {
    const named = line.match(/^Runs (.*) first\.$/)?.[1];
    assert.ok(named && named.split(', ').every((name) => names.includes(name)), `"${line}" names situations on the page`);
  }
  await page.close();
});

test("the menu marks the guide showing, lists its sections, and opens an other situation's fold when one is picked", async () => {
  const page = await openGuide(spoken());
  const current = page.locator('#site-nav a[aria-current="page"]');
  assert.equal(await current.count(), 1, 'one menu link is marked current');
  assert.ok((await current.getAttribute('href')).includes('transcription.arazzo'), "it is this guide's");
  const listed = await page.$$eval('#site-nav .scenario-under > a', (links) => links.map((link) => link.getAttribute('href')));
  const main = await page.$$eval('#stage > .wfsec > h2', (headings) => headings.map((h) => `#${h.id}`));
  assert.deepEqual(listed, main, 'its main-path sections are listed under it, in order');
  const others = page.locator('#site-nav .nav-others');
  const folds = await page.locator('#stage > details.flow-fold:has(.wfsec)').count();
  assert.equal(await others.locator('summary .count').textContent(), String(folds), 'Other situations counts them');
  await others.locator('summary').click();
  const pick = others.locator('a').last();
  const target = (await pick.getAttribute('href')).slice(1);
  await pick.click();
  const fold = page.locator(`[id="${target}"]`);
  assert.equal(await fold.evaluate((summary) => summary.parentElement.open), true, 'its fold opens');
  await page.waitForFunction((id) => {
    const box = document.getElementById(id).getBoundingClientRect();
    return box.top > -2 && box.top < window.innerHeight;
  }, target);
  await page.close();
});

test('picking another guide in the menu shows it from the top, on fresh data', async () => {
  const page = await openGuide(spoken());
  await page.getByRole('button', { name: 'Run this step' }).filter({ visible: true }).first().click();
  await page.locator('#stage .panel.step.passed').first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 800));
  const other = page.locator('#site-nav a.nav-link[href*="#tour="]:not([aria-current])').filter({ visible: true }).first();
  const name = (await other.textContent()).trim();
  await other.click();
  await page.waitForFunction((title) => document.querySelector('#masthead h1')?.textContent === title, name);
  assert.equal(await page.locator('#masthead .page-crumbs > span:last-child').textContent(), name, 'the breadcrumb names it');
  assert.ok((await page.title()).endsWith(name), 'the window title names it');
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'it shows from the top');
  assert.equal(await page.locator('#stage .panel.step.passed, #stage .panel.step.failed').count(), 0, 'nothing has run on it yet');
  await page.close();
});

test("a guide's title shows once, and it has no menu of its own", async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    assert.equal(await page.locator('h1').count(), 1, `${href}: one title`);
    assert.equal(await page.locator('#stage nav, #stage h1, #stage h2:text-is("Scenarios")').count(), 0, `${href}: no second menu or title in the page`);
    await page.close();
  }
});

test('a section says all of what happens in it, with no Show more to open', async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    assert.equal(await page.locator('#stage .wfsec > .lede details, #stage .wfsec > details.more').count(), 0, `${href}: no folded description`);
    assert.equal(await page.locator('#stage .wfsec').getByText('Show more', { exact: true }).count(), 0, `${href}: no Show more`);
    await page.close();
  }
});

test("Who's involved lists everyone in the guide, and each name in a step says who they are on hover", async () => {
  const page = await openGuide(spoken());
  const who = page.locator('#stage details.flow-fold:has(> summary:text-is("Who\'s involved"))');
  assert.equal(await who.evaluate((box) => box.open), true, 'it starts open');
  const people = new Map(await who.locator('table.who tr').evaluateAll((rows) => rows.map((row) => [row.cells[0].textContent, row.cells[1].textContent])));
  assert.ok(people.size > 0, 'it lists people and parts');
  for (const [name, description] of people) assert.ok(description.length > 0, `${name} has a description`);
  const pills = await page.$$eval('#stage .panel.step .actors .actor', (all) => all.map((pill) => [pill.textContent, pill.title]));
  assert.ok(pills.length > 0, 'steps name who is in them');
  for (const [name, title] of pills) assert.equal(title, people.get(name), `${name}'s pill says what Who's involved says`);
  await page.close();
});

test("the Learn more link goes to the domain's doc", async () => {
  const page = await openGuide(spoken());
  const link = page.locator('#stage p.small:has-text("Learn more:") a');
  assert.equal(await link.count(), 1, 'there is a Learn more link');
  const url = new URL(await link.getAttribute('href'), page.url());
  url.hash = '';
  const answer = await page.request.get(url.href);
  assert.equal(answer.status(), 200, `${url.pathname} is there`);
  await page.close();
});

test("a step's call or event goes to its row on the resource page, opened", async () => {
  const page = await openGuide(spoken());
  const hrefs = await page.$$eval('#stage > .wfsec .panel.step p.path a', (links) => [...new Set(links.map((link) => link.href))]);
  assert.ok(hrefs.some((href) => href.includes('#op-')) && hrefs.some((href) => href.includes('#event-')), 'there are calls and events to follow');
  for (const href of hrefs) {
    await page.goto(href);
    const id = decodeURIComponent(new URL(href).hash.slice(1));
    const row = page.locator(`[id="${id}"]`);
    await row.waitFor({ state: 'attached' });
    assert.equal(await row.evaluate((element) => (element.matches('details') ? element : element.querySelector(':scope > details') ?? element.closest('details'))?.open ?? false), true, `${id} is open`);
  }
  await page.close();
});

test('a guide has no Activity switch', async () => {
  for (const href of guides) {
    const page = await openGuide(href);
    assert.equal(await page.locator('#stage :is(button, label, summary, .toolbar a)').filter({ hasText: /activity/i }).count(), 0, `${href}: no control for Activity`);
    assert.deepEqual(await page.$$eval('#stage input[type="checkbox"]', (boxes) => boxes.map((box) => box.parentElement.textContent.trim())), ['Show internal steps'], `${href}: the only switch is Show internal steps`);
    await page.close();
  }
});

test('Show internal steps is partly ticked when some groups are open, and ticked when all are, however they were opened', async () => {
  const page = await openGuide(spoken());
  const box = page.getByLabel('Show internal steps');
  const state = () => box.evaluate((input) => ({ checked: input.checked, partly: input.indeterminate }));
  assert.deepEqual(await state(), { checked: false, partly: false }, 'none open');

  const closed = page.locator('#stage details.flow-fold:not([open]) > summary');
  while (await closed.count() > 0) await closed.first().click();
  const markers = page.locator('#stage .hgroup > button.hidden-steps');
  await markers.first().click();
  assert.deepEqual(await state(), { checked: false, partly: true }, 'one opened by its marker');

  const shut = page.locator('#stage .hgroup:not(.open) > button.hidden-steps');
  while (await shut.count() > 0) await shut.first().click();
  assert.deepEqual(await state(), { checked: true, partly: false }, 'every one opened by its marker');

  // Unticked, every group closes, and stays closed when the page draws again after a step runs.
  await box.uncheck();
  assert.equal(await page.locator('#stage .hgroup.open').count(), 0, 'unticking closes them all');
  await page.getByRole('button', { name: 'Run this step' }).filter({ visible: true }).first().click();
  await page.locator('#stage .panel.step.passed').first().waitFor();
  assert.equal(await page.locator('#stage .hgroup.open').count(), 0, 'still closed after a step runs');
  assert.deepEqual(await state(), { checked: false, partly: false }, 'and the box still unticked');
  await page.close();
});

test('a guide with no internal steps has no Show internal steps', async () => {
  let checked = 0;
  for (const href of guides) {
    const page = await openGuide(href);
    const has = await page.locator('#stage .hgroup').count() > 0;
    assert.equal(await page.getByLabel('Show internal steps').isVisible(), has, `${href}: shown only with internal steps`);
    if (!has) checked += 1;
    await page.close();
  }
  assert.ok(checked > 0, 'the harness has a guide with no internal steps');
});
