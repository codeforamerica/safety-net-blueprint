/**
 * Whether npm publishes a file of a package, by its package.json `files`, as
 * npm's own packer (npm-packlist) decides it:
 *
 *   - Without `files`, everything is published.
 *   - Each entry is a gitignore-style pattern, matched in order, the last
 *     that matches deciding: an entry includes what it matches, and one
 *     starting with `!` excludes it. A pattern with no `/` matches a name at
 *     any depth; case doesn't matter; names starting with `.` match too.
 *   - An entry that's a folder includes everything under it, and an entry
 *     matching a folder matches what's inside.
 *   - An entry that names a file that exists is published even when a later
 *     `!` entry matches it, and one that's `!` and a file that exists leaves
 *     it out whatever a later entry says.
 *   - Some files are always published: package.json, a README, COPYING,
 *     LICENSE or LICENCE at the root, and the files `main`, `browser` and
 *     `bin` name. Some never are: .git and node_modules at the root, any
 *     .npmrc, and package-lock.json, yarn.lock and pnpm-lock.yaml at the root.
 *
 * Those last rules are npm-packlist's own, in its order, applied after
 * `files`, the last that matches deciding.
 */

import { existsSync, statSync } from 'fs';
import { join } from 'path';
import { minimatch } from 'minimatch';

const OPTIONS = { dot: true, nocase: true, matchBase: true };

/** A path as `files` writes one: no `./` or leading `/`, no trailing slash. */
const tidy = (path) => path.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '');

/**
 * Whether a gitignore-style pattern matches a path or a folder it's in. A
 * pattern starting with `/` is anchored at the package's root.
 *
 * @param {string} path - Relative to the package, with `/`
 * @param {string} pattern
 * @returns {boolean}
 */
function matches(path, pattern) {
  const anchored = pattern.startsWith('/');
  const glob = anchored ? pattern.slice(1) : pattern;
  const options = anchored ? { ...OPTIONS, matchBase: false } : OPTIONS;
  const parts = path.split('/');
  return parts.some((_, i) => minimatch(parts.slice(0, i + 1).join('/'), glob, options));
}

/**
 * @param {object} pkg - The parsed package.json
 * @param {string} dir - The package's folder, to tell a file or folder entry from a pattern
 * @returns {(path: string) => boolean} Whether npm publishes a path, relative to the package
 */
export function publishedBy(pkg, dir) {
  if (!Array.isArray(pkg?.files)) return () => true;

  const rules = [];
  const requiredFiles = [];
  for (const entry of pkg.files) {
    const exclude = entry.startsWith('!');
    let pattern = tidy(entry.replace(/^!+/, ''));
    if (entry.endsWith('/*')) pattern += '*';
    const found = join(dir, pattern);
    const stat = existsSync(found) ? statSync(found) : null;
    // As npm does: a file entry joins the strict rules, at their front, so it
    // outlasts every `files` pattern after it; `!` before it leaves it out.
    if (stat?.isFile()) requiredFiles.unshift(`${exclude ? '' : '!'}/${pattern}`);
    else rules.push({ exclude, patterns: stat?.isDirectory() ? [pattern, `${pattern}/**`] : [pattern] });
  }

  // npm-packlist's strict rules, in its order: `!` keeps, anything else leaves out.
  const strict = [
    ...requiredFiles,
    '/.git',
    '!/package.json',
    '!/readme{,.*[^~$]}',
    '!/copying{,.*[^~$]}',
    '!/license{,.*[^~$]}',
    '!/licence{,.*[^~$]}',
    '/.git',
    '/node_modules',
    '.npmrc',
    '/package-lock.json',
    '/yarn.lock',
    '/pnpm-lock.yaml',
    ...[pkg.browser, pkg.main].filter((path) => typeof path === 'string').map((path) => `!/${tidy(path)}`),
    ...(typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin ?? {})).map((path) => `!/${tidy(path)}`),
  ];

  return (path) => {
    const at = tidy(path);
    let published = false;
    for (const { exclude, patterns } of rules) {
      if (patterns.some((pattern) => matches(at, pattern))) published = !exclude;
    }
    for (const rule of strict) {
      const keep = rule.startsWith('!');
      if (matches(at, keep ? rule.slice(1) : rule)) published = keep;
    }
    return published;
  };
}
