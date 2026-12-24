/**
 * Each package's docs, carried into the build beside its contracts.
 *
 * A package keeps its docs in a `docs/` folder beside its `blueprint.yaml`
 * (this package's docs/conventions/contract-files.yaml, design_docs), and the build copies
 * that folder to the package's place in the build, the set's own to the
 * build's root. Release copies the build as it is, so a release has them too,
 * and the explorer shows them from either. Docs are Markdown, which the
 * build, validation and the mock skip, so they change nothing they do.
 */

import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, join, relative } from 'path';

/** The folder a package keeps its docs in, beside its blueprint.yaml. */
export const DOCS_FOLDER = 'docs';

/** Files written as text; anything else, such as an image, is carried as base64. */
const TEXT = /\.(md|ya?ml|json|txt|csv|svg|html?)$/i;

/** Every file under a folder, dot-prefixed ones left out. */
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true })
  .filter((entry) => !entry.name.startsWith('.'))
  .flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : entry.isFile() ? [path] : [];
  });

/**
 * The files of every package's `docs/` folder, each at its package's place
 * in the build, as a build's other files are returned for its caller to write.
 *
 * @param {import('../../types.js').Doc[]} docs - The set, with each package's blueprint.yaml
 * @returns {{ package: string|null, path: string, content: string, encoding?: 'base64' }[]}
 */
export function packageDocs(docs) {
  return docs
    .filter((doc) => doc.type === 'package' && doc.path && doc.relativePath)
    .flatMap((doc) => {
      const from = join(dirname(doc.path), DOCS_FOLDER);
      if (!existsSync(from)) return [];
      const to = join(dirname(doc.relativePath), DOCS_FOLDER);
      return filesUnder(from).map((file) => {
        const path = join(to, relative(from, file)).replace(/\\/g, '/');
        return TEXT.test(file)
          ? { package: doc.package ?? null, path, content: readFileSync(file, 'utf8') }
          : { package: doc.package ?? null, path, content: readFileSync(file).toString('base64'), encoding: 'base64' };
      });
    });
}
