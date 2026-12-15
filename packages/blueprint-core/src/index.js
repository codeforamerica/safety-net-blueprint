/**
 * Blueprint core — the contract pipeline.
 *
 *   discover(path, type?) find contract files on disk
 *   load(file)            parse what discover found into a Doc, or make one
 *                         from content in hand; the browser's takes content only
 *   generate(docs, type)  derive an artifact: 'graph', 'postman', 'artifact'
 *   extract(docs, type)   read out a fact the documents already state
 *   build(docs, opts)     the build: apply overlays, generate, resolve relationships
 *                         (resolve, its former name, is deprecated)
 *   validate(docs)        check contracts against their schemas
 *   release(docs, env)    release a build for one environment; in Node it
 *                         also validates the release and runs release-phase
 *                         generators
 *
 * Only `discover` touches the filesystem for input; only the caller writes
 * output. Everything between operates on documents already in memory.
 *
 * `extract` and `generate` come from `./browser.js`, which is also published as
 * the `/browser` subpath — they need no filesystem, and defining that set in
 * one place keeps the two entries from drifting (#448). This entry is that set
 * plus the four that read from disk.
 */

export * from './browser.js';

export { discover } from './discover.js';
// Node's load also reads a file by its path; it takes the place of the
// browser's, which export * would otherwise bring in.
export { load } from './load.js';
export { build, resolve } from './build.js';
// Node's release also runs packages' release-phase generators, which a page
// can't; it takes the place of the browser's, as load does.
export { release } from './release.js';
export { validate } from './validate.js';

