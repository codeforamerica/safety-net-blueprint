/**
 * An environment's config, carried in its release: config/ beside its
 * contracts, as the Twelve-Factor App's release is the build and the
 * environment's config together. Whatever runs the contracts, such as the
 * mock server or the explorer's portal, takes the release and finds its
 * config there.
 *
 *   config/routing.yaml      where its calls go (blueprint-core's
 *                            schemas/routing-schema.yaml), checked against
 *                            the release
 *   config/adapters/NAME.js  each module a routing entry names as its
 *                            handler, bundled with what it imports, as
 *                            serverless tools bundle each function's handler
 *                            (AWS CDK's NodejsFunction, SST), so the release
 *                            holds it whatever the source's layout
 *   config/FILE              any other config file, as it is, at its path in
 *                            the environment's folder, such as a tool's
 *                            settings for the environment
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import yaml from 'js-yaml';
import { validateRouting } from '@codeforamerica/blueprint-core';
import { ROUTING } from './environments.js';

/** The folder of a release that holds its config, which its manifest names. */
export const CONFIG = 'config';

/**
 * Write an environment's config into its release.
 *
 * @param {{ routing: string|null, config: { from: string, path: string }[], name: string }} environment - As environmentsOf gives it
 * @param {import('@codeforamerica/blueprint-core').Doc[]} docs - Its release, which the routing is checked against
 * @param {string} releaseDir
 * @returns {Promise<string[]>} The files written, each within the release
 * @throws {Error} When the routing doesn't match the release, a module it names can't be bundled,
 *   or two config files share a name
 */
export async function writeConfig(environment, docs, releaseDir) {
  const written = [];
  // The modules the routing names, which go in bundled, not as they are.
  const handlers = new Set();
  const dir = join(releaseDir, CONFIG);
  const write = (path, content) => {
    if (written.includes(path)) throw new Error(`${environment.name} has two config files at config/${path}, one of them a bundled adapter. Rename one.`);
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
    written.push(path);
  };

  if (environment.routing) {
    const document = yaml.load(readFileSync(environment.routing, 'utf8'));
    const { errors } = validateRouting(document, docs);
    if (errors.length) throw new Error(`${environment.routing} is not valid for ${environment.name}:\n${errors.map((e) => `  ${e}`).join('\n')}`);
    const { build } = await import('esbuild');
    const bundled = new Map();
    const entries = [];
    for (const entry of document.routing ?? []) {
      if (typeof entry.handler !== 'string') { entries.push(entry); continue; }
      const source = resolve(dirname(environment.routing), entry.handler);
      handlers.add(source);
      if (!bundled.has(source)) {
        const stem = basename(source, extname(source));
        let name = `adapters/${stem}.js`;
        for (let n = 2; [...bundled.values()].includes(name); n++) name = `adapters/${stem}-${n}.js`;
        // Its own imports bundled in; a package it imports by name stays an
        // import, found where the release runs.
        const result = await build({ entryPoints: [source], bundle: true, format: 'esm', platform: 'neutral', packages: 'external', write: false, logLevel: 'error' });
        write(name, result.outputFiles[0].text);
        bundled.set(source, name);
      }
      entries.push({ ...entry, handler: `./${bundled.get(source)}` });
    }
    write(ROUTING, `# ${environment.name}'s routing, written by blueprint-release from ${basename(environment.routing)}. Don't edit.\n${yaml.dump({ ...document, routing: entries }, { lineWidth: -1, noRefs: true })}`);
  }

  for (const { from, path } of environment.config) {
    if (handlers.has(from)) continue;
    write(path, readFileSync(from));
  }
  return written.map((path) => `${CONFIG}/${path}`);
}
