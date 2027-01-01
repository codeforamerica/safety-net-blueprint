import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderCodeSamples } from '../../../src/lib/operation-page.js';

/** The names of the tabs in one row of the block. */
const tabsIn = (row) => [...row.matchAll(/<button type="button" data-[^>]*>([^<]*)</g)].map(([, name]) => name);

describe('renderCodeSamples', () => {
  it('is nothing for an operation with no samples', () => {
    assert.equal(renderCodeSamples(undefined), '');
    assert.equal(renderCodeSamples([]), '');
  });

  it('has one tab for each language, and no second row when each has one sample', () => {
    const html = renderCodeSamples([{ lang: 'curl', source: 'curl x' }, { lang: 'TypeScript', source: 'call()' }]);
    assert.deepEqual(tabsIn(html.match(/<div class="tabs">.*?<\/div>/s)[0]), ['curl', 'TypeScript']);
    assert.doesNotMatch(html, /variants/);
    assert.match(html, /<pre data-lang="curl" data-sample="0">curl x<\/pre>/);
    assert.match(html, /<pre data-lang="TypeScript" data-sample="0" hidden>call\(\)<\/pre>/);
  });

  it("puts a language's samples in a second row, named by label, or by the language and its place", () => {
    const html = renderCodeSamples([
      { lang: 'curl', source: 'a' },
      { lang: 'curl', label: 'HTTPie', source: 'b' },
      { lang: 'curl', source: 'c' },
    ]);
    assert.deepEqual(tabsIn(html.match(/<div class="tabs">.*?<\/div>/s)[0]), ['curl']);
    assert.deepEqual(tabsIn(html.match(/<div class="tabs variants".*?<\/div>/s)[0]), ['curl', 'HTTPie', 'curl 3']);
  });

  it('escapes the source, which is shown as written', () => {
    assert.match(renderCodeSamples([{ lang: 'curl', source: "curl '<x>'" }]), /curl &#39;&lt;x&gt;&#39;|curl '&lt;x&gt;'/);
  });
});
