/**
 * Where the harness's contracts and generated outputs are, for the tests of
 * every package. A test names these rather than a path of its own, so a
 * folder moves in one place.
 *
 * The build is what blueprint-build wrote; the release is that build
 * released for dev-localhost, with no overlay and the mock server's addresses
 * on this machine, as the mock runs it. A
 * test of the build reads the build; a test that runs the contracts reads
 * the release.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const harnessDir = dirname(fileURLToPath(import.meta.url));
/** The harness's blueprint.yaml: its contracts and its settings, which a build starts from. */
export const blueprintFile = join(harnessDir, 'blueprint.yaml');
export const contractsDir = join(harnessDir, 'contracts');
export const contractOverlaysDir = join(harnessDir, 'contracts/overlays');
/** Its environments, each a folder of its own: its values in .env, and its overlays. */
export const environmentsDir = join(harnessDir, 'environments');

/** The build. */
export const buildDir = join(harnessDir, 'generated/build');
/** The build with every $ref inlined. */
export const bundledDir = join(harnessDir, 'generated/bundled');
/** Where the build's releases go, each in a folder of its environment's name. */
export const releasesDir = join(harnessDir, 'generated/release');
/** The build released for dev-localhost. */
export const releaseDir = join(releasesDir, 'dev-localhost');
/** The release as one artifact, which a page or the mock boots from. */
export const contractsArtifact = join(harnessDir, 'generated/contracts.json');
/** The release's TypeScript clients, as the generator makes them by default, sending with axios. */
export const clientsDir = join(harnessDir, 'generated/clients');
/** The same clients sending with fetch, which a page bundles, as the explorer's playground does. */
export const fetchClientsDir = join(harnessDir, 'generated/fetch-clients');
export const postmanDir = join(harnessDir, 'generated/postman');
export const schemasDir = join(harnessDir, 'generated/schemas');
/** The explorer's portal: the build's site, with each environment's release. */
export const explorerDir = join(harnessDir, 'generated/portal');
