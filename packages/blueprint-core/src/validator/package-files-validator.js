/**
 * Files a package needs that its package.json's `files` leaves out of what
 * it publishes: its blueprint.yaml, its sources, and the files its
 * validators' and generators' commands run.
 *
 * Without this, a package works where it's written and is broken where it's
 * installed: npm publishes only what `files` names, so a validator's script,
 * or a folder of contracts, would be missing from the package. Checked only
 * where the package's own package.json is beside its blueprint.yaml, as in
 * its source; a build's copy has none. A package.json without `files`
 * publishes everything, and an entry with a glob in it isn't matched here, so
 * neither is reported.
 */

import { existsSync, statSync } from 'fs';
import { dirname, join, normalize, relative, isAbsolute } from 'path';
import { readPackageJson } from '../read-package.js';
import { at } from './pointer.js';

/** A path within the package, as `files` writes one: no `./`, no trailing slash. */
const tidy = (path) => normalize(path).replace(/^\.\//, '').replace(/\/+$/, '');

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
    if (pkg.files.some((entry) => /[*?[\]{}!]/.test(entry))) continue;

    const listed = pkg.files.map(tidy);
    const published = (path) => listed.some((entry) => path === entry || path.startsWith(`${entry}/`));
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
      if (!published(path)) missing(path, 'one of its sources', 'sources', i);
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
