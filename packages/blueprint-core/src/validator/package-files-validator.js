/**
 * Files a package needs that its package.json's `files` leaves out of what
 * it publishes: its blueprint.yaml, its sources, and the files its
 * validators' and generators' commands run.
 *
 * Without this, a package works where it's written and is broken where it's
 * installed: npm publishes only what `files` names, so a validator's script,
 * or a folder of contracts, would be missing from the package. What `files`
 * publishes is decided as npm decides it, patterns and `!` included
 * (npm-files.js). Checked only where the package's own package.json is beside
 * its blueprint.yaml, as in its source; a build's copy has none. A source is
 * published when every file in it is.
 */

import { existsSync, readdirSync, statSync } from 'fs';
import { dirname, join, normalize, relative, isAbsolute } from 'path';
import { readPackageJson } from '../read-package.js';
import { publishedBy } from '../npm-files.js';
import { at } from './pointer.js';

/** A path within the package, as `files` writes one: no `./`, no trailing slash. */
const tidy = (path) => normalize(path).replace(/^\.\//, '').replace(/\/+$/, '');

/** Every file under a folder, relative to the package's folder, node_modules left out. */
function filesUnder(dir, folder) {
  const start = join(dir, folder);
  if (!existsSync(start) || !statSync(start).isDirectory()) return [];
  return readdirSync(start, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath ?? entry.path, entry.name)).replace(/\\/g, '/'))
    .filter((path) => !path.split('/').includes('node_modules'));
}

/**
 * @param {{ docs: import('../types.js').Doc[] }} input - The contract set
 * @returns {{ rule: string, message: string, path: string }[]} What it found, as a validator returns it (defs/validators.yaml, Output)
 */
export function unpublishedFiles({ docs }) {
  const findings = [];
  for (const doc of docs.filter((d) => d.type === 'package' && d.package)) {
    const dir = dirname(doc.path);
    const pkg = readPackageJson(dir);
    if (pkg?.name !== doc.package || !Array.isArray(pkg.files)) continue;

    const published = publishedBy(pkg, dir);
    const missing = (path, what, ...keys) => {
      findings.push({
        rule: 'unpublished-file',
        message: `${doc.package} needs ${path}, ${what}, but package.json's files leaves it out, so it won't be in the published package. Add ${path} to files.`,
        path: at(doc, ...keys),
      });
    };

    if (!published('blueprint.yaml')) missing('blueprint.yaml', 'which declares the package');
    (doc.content?.sources ?? []).forEach((source, i) => {
      const path = tidy(source);
      const left = filesUnder(dir, path).filter((file) => !published(file));
      if (left.length === 0) return;
      const named = left.length > 3 ? `${left.slice(0, 3).join(', ')} and ${left.length - 3} more` : left.join(', ');
      findings.push({
        rule: 'unpublished-file',
        message: `${doc.package} needs ${path}, one of its sources, but package.json's files leaves out ${named}, so ${left.length === 1 ? "it won't" : "they won't"} be in the published package. Add ${path} to files, or patterns that match them.`,
        path: at(doc, 'sources', i),
      });
    });
    for (const [field, kind] of [['validators', 'a validator'], ['generators', 'a generator']]) {
      (doc.content?.[field] ?? []).forEach(({ command = [] }, i) => {
        command.forEach((arg, j) => {
          const inside = relative(dir, join(dir, arg));
          if (inside.startsWith('..') || isAbsolute(arg)) return;
          const file = join(dir, inside);
          if (!existsSync(file) || !statSync(file).isFile()) return;
          const path = tidy(inside);
          if (!published(path)) missing(path, `which ${kind} runs`, field, i, 'command', j);
        });
      });
    }
  }
  return findings;
}
