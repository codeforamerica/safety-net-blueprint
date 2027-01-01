/**
 * blueprint-scaffold project: start a blueprint project, the files npm and the
 * blueprint need to find its contracts and docs, so its author writes
 * contracts, not packaging. The same start serves a contract set of one's own
 * and a package others use; a package also gives its files a URL.
 *
 * Writes, in --out (the current folder by default):
 *   blueprint.yaml  sources: [contracts]; with --url, the URL prefix its files
 *                   are known by; without, the outputs setting, commented out,
 *                   with its defaults
 *   package.json    its name, files that publish blueprint.yaml, contracts/
 *                   and docs/, and a peer dependency on blueprint-core
 *   contracts/      where its contracts go
 *   docs/           where its docs go
 *
 * Refuses to overwrite a blueprint.yaml or package.json that's already there.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const CORE = '@codeforamerica/blueprint-core';


/** The blueprint-core versions this CLI works with, as a project's peer dependency: `^0.5.0` → `>=0.5.0`. */
function coreRange() {
  const cli = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  return `>=${cli.dependencies[CORE].replace(/^[\^~>=]+/, '')}`;
}

/**
 * Write a new project's files.
 *
 * @param {{ name: string, url?: string, out: string }} options
 * @returns {string[]} The paths it wrote
 * @throws {Error} When an argument is wrong, or a file it would write is already there
 */
export function scaffoldProject({ name, url, out }) {
  if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/.test(name ?? '')) {
    throw new Error(`--name must be an npm package name, such as @your-org/tickets; got ${name ?? 'nothing'}.`);
  }
  if (url !== undefined && !/^https?:\/\/[^/]+\/(.*\/)?$/.test(url)) {
    throw new Error(`--url must be a URL prefix ending in "/", such as https://your-org.example/tickets/; got ${url}.`);
  }
  const files = { blueprint: join(out, 'blueprint.yaml'), pkg: join(out, 'package.json') };
  for (const path of Object.values(files)) {
    if (existsSync(path)) throw new Error(`${path} is already there; not overwriting it.`);
  }

  mkdirSync(join(out, 'contracts'), { recursive: true });
  mkdirSync(join(out, 'docs'), { recursive: true });
  writeFileSync(files.blueprint, [
    '$schema: https://contracts.codeforamerica.org/core/schemas/blueprint-schema.yaml',
    '',
    '# Where the project\'s contracts are.',
    'sources: [contracts]',
    ...(url
      ? ['', '# The URL prefix its files are known by: another project\'s $ref names one', '# by this prefix plus its path under contracts/.', `url: ${url}`]
      : ['', '# For a package other projects use, add the URL prefix its files are known', '# by, such as url: https://your-org.example/tickets/']),
    // A setting, so only for a contract set: a package other projects use,
    // given a URL, makes none.
    ...(url ? [] : [
      '',
      '# Where packages\' generators put their files, each package\'s under its own',
      '# folder: generators, the contracts they add to the build, in generated/;',
      '# dist, what they make for people and tools, such as a site or clients,',
      '# in dist/. Uncomment to choose other folders.',
      '# outputs:',
      '#   generators: generated',
      '#   dist: dist',
    ]),
    '',
  ].join('\n'));
  writeFileSync(files.pkg, `${JSON.stringify({
    name,
    version: '0.1.0',
    files: ['blueprint.yaml', 'contracts/', 'docs/'],
    peerDependencies: { [CORE]: coreRange() },
  }, null, 2)}\n`);
  return [files.blueprint, files.pkg, join(out, 'contracts/'), join(out, 'docs/')];
}
