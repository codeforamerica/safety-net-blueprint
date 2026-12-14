/**
 * Running a package's commands: its validators (validator/validators.js) and
 * its generators (generators.js). Each is a program in any language that
 * reads the contract set as JSON on stdin and writes what it produced as JSON
 * on stdout, as a protoc plugin reads its request and writes its response.
 * What's here is what the two share: running a command, the input every one
 * reads, and finding the package's folder, which is where it runs.
 */

import { spawnSync } from 'child_process';
import { dirname } from 'path';
import { locate } from './packages.js';
import { readPackageJson } from './read-package.js';
import { followRef, indexByRelativePath, pointerInto, splitRef } from './ref-lookup.js';

/**
 * Run a validator's or generator's command on the set, as JSON, and return
 * what it printed. Throws an error with the rule to report when the command
 * can't run, exits with an error, or prints something that isn't JSON.
 *
 * @param {string[]} command - The program and its arguments
 * @param {string} cwd - The folder it runs in
 * @param {string} input - The Input, as JSON
 * @param {'validator'|'generator'} kind - What it is, which the rules name
 * @returns {*} What it printed, parsed
 */
export function run(command, cwd, input, kind) {
  const fail = (rule, message) => Object.assign(new Error(message), { rule });
  const result = spawnSync(command[0], command.slice(1), { cwd, input, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  // A broken pipe from a program that ran and exited only means it didn't read
  // all of its input, which it needn't; it's judged by how it exited.
  const ranAndExited = result.error?.code === 'EPIPE' && (result.status !== null || result.signal !== null);
  if (result.error && !ranAndExited) throw fail(`${kind}-not-run`, `couldn't be run: ${result.error.message}`);
  if (result.status !== 0) {
    const said = result.stderr.trim();
    throw fail(`${kind}-failed`, `exited with ${result.status ?? result.signal}${said ? `: ${said}` : '.'}`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch (err) {
    throw fail(`${kind}-output-invalid`, `printed something that isn't JSON: ${err.message}`);
  }
}

/**
 * The folder of the package a blueprint.yaml belongs to: its own folder when
 * that's the package, as in a set read from source; a folder above it that's
 * the package, as for a package's build of itself, the way Node lets a
 * package import itself by name; or else the package installed where Node
 * would find it from there, as for a build of a set that uses it.
 */
export function packageDir(doc) {
  const own = dirname(doc.path);
  for (let dir = own; ; dir = dirname(dir)) {
    if (readPackageJson(dir)?.name === doc.package) return dir;
    if (dirname(dir) === dir) break;
  }
  return locate(doc.package, own);
}

/**
 * The Input, as JSON: each document's fields, and what its refs() and
 * model() return, as data, so a validator or generator in any language has what a Doc's
 * helpers give. An external ref also names the document it points at, and
 * its target there, as resolveRef finds it. An OpenAPI model's resources name
 * their parent by its item path instead of linking it, since JSON can't hold
 * the loop.
 *
 * @param {import('./types.js').Doc[]} docs
 * @returns {string}
 */
export function commandInput(docs) {
  const byRelativePath = indexByRelativePath(docs);
  const pathByRelativePath = new Map(docs.filter((d) => d.relativePath).map((d) => [d.relativePath, d.path]));
  const byUrl = new Map([
    ...docs.filter((d) => typeof d.content?.$id === 'string').map((d) => [d.content.$id, d]),
    ...docs.filter((d) => d.url).map((d) => [d.url, d]),
  ]);

  const refsOf = (doc) => {
    let refs;
    try { refs = doc.refs(); } catch { return []; }
    return [...refs].map(([ref, entry]) => {
      if (!entry.external) return { ref, ...entry, document: doc.path };
      const { file, pointer } = splitRef(ref);
      const byAddress = byUrl.get(file);
      if (byAddress) {
        const target = pointerInto(byAddress.content, pointer);
        return { ref, ...entry, resolved: target !== undefined, target: target ?? null, document: byAddress.path };
      }
      const found = followRef(ref, byRelativePath, doc.relativePath);
      return { ref, ...entry, resolved: Boolean(found), target: found?.node ?? null, document: found ? pathByRelativePath.get(found.relativePath) ?? null : null };
    });
  };

  const modelOf = (doc) => {
    let model;
    try { model = doc.model(); } catch { return null; }
    if (!model?.resources) return model ?? null;
    return {
      ...model,
      resources: model.resources.map((r) => ({
        name: r.name,
        parent: r.parent ? r.parent.path('item') : null,
        collection: r.collection,
        item: r.item,
        paths: { collection: r.path('collection'), item: r.path('item') },
      })),
    };
  };

  return JSON.stringify({
    docs: docs.map((doc) => ({
      path: doc.path,
      relativePath: doc.relativePath,
      url: doc.url,
      package: doc.package,
      type: doc.type,
      domain: doc.domain,
      capability: doc.capability,
      api: doc.api,
      protocols: doc.protocols,
      adapter: doc.adapter,
      content: doc.content,
      refs: refsOf(doc),
      model: modelOf(doc),
    })),
  });
}
