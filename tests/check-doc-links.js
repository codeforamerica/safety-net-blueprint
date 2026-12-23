/**
 * Every relative link in the repo's Markdown docs leads to a file that's
 * there, and a link to a heading leads to a heading that's there, by the
 * anchor GitHub and the Explorer both give it. Links in code blocks are
 * examples, not links, so they aren't checked.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { dirname, join, normalize } from 'path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headingId } from '../packages/blueprint-explorer/src/lib/site-pages.js';

/** The Markdown docs: the root's, each package's docs/ folder, and the READMEs. */
function docs() {
  const under = (dir) => (existsSync(dir) ? readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? under(path) : name.endsWith('.md') ? [path] : [];
  }) : []);
  const packages = readdirSync('packages').filter((name) => existsSync(join('packages', name, 'package.json')));
  return [
    'README.md',
    ...under('docs'),
    ...packages.flatMap((name) => [join('packages', name, 'README.md'), ...under(join('packages', name, 'docs'))]),
  ].filter((path) => existsSync(path));
}

/** A Markdown file's text with its code blocks taken out, and its inline code too unless kept. */
const prose = (text, { inline = false } = {}) => {
  const blocks = text.replace(/```[\s\S]*?```/g, '');
  return inline ? blocks : blocks.replace(/`[^`\n]*`/g, '');
};

/** The anchors a Markdown file's headings get, a repeated one numbered. */
function anchorsOf(path) {
  const seen = new Map();
  const anchors = new Set();
  for (const [, heading] of prose(readFileSync(path, 'utf8'), { inline: true }).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = headingId(heading);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count ? `${base}-${count}` : base);
  }
  return anchors;
}

test('every relative link in the docs leads to a file, and a heading, that are there', () => {
  const broken = [];
  for (const file of docs()) {
    for (const [, href] of prose(readFileSync(file, 'utf8')).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(href)) continue;
      const [path, anchor] = href.split('#');
      const target = path ? normalize(join(dirname(file), decodeURI(path))) : file;
      if (!existsSync(target)) broken.push(`${file}: ${href} (no such file)`);
      else if (anchor && target.endsWith('.md') && !anchorsOf(target).has(anchor)) broken.push(`${file}: ${href} (no such heading)`);
    }
  }
  assert.deepEqual(broken, [], `Broken links:\n${broken.join('\n')}`);
});
