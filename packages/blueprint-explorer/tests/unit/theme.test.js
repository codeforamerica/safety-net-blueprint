/**
 * The site's colors (src/lib/theme.js): Code for America's by default, the
 * set's where it gives them, and a lighter version worked out from a color
 * the set gives; defined on every page, so pages use them by name.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { themeColors, DEFAULT_COLORS } from '../../src/lib/theme.js';
import { addColors } from '../../src/lib/site-colors.js';

test('with no colors set, every color is Code for America\'s', () => {
  assert.deepEqual(themeColors(), DEFAULT_COLORS);
});

test('a color the set gives is used, and its lighter versions are worked out from it unless it gives them too', () => {
  const colors = themeColors({ secondary: '#3a7bd5', 'secondary-lighter': '#eef4fc' });
  assert.equal(colors.secondary, '#3a7bd5');
  assert.equal(colors['secondary-lighter'], '#eef4fc');
  assert.equal(colors['secondary-light'], 'color-mix(in srgb, var(--color-secondary) 40%, white)');
  assert.equal(colors.primary, DEFAULT_COLORS.primary, 'one it doesn\'t give stays');
});

test('every page defines the colors first in its head, once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'explorer-colors-'));
  const page = join(dir, 'index.html');
  writeFileSync(page, '<!doctype html><html><head><title>x</title></head><body></body></html>');
  addColors(dir, { primary: '#1d4f91' });
  addColors(dir, { primary: '#1d4f91' });
  const html = readFileSync(page, 'utf8');
  assert.match(html, /<head><!-- the site's colors --><style>:root\{--color-primary:#1d4f91;/);
  assert.equal(html.match(/the site's colors/g).length, 1);
});
