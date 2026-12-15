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
export const environmentsDir = join(harnessDir, 'environments');
export const explorerConfigDir = join(harnessDir, 'explorer');

/** The build. */
export const buildDir = join(harnessDir, 'generated/build');
/** The build with every $ref inlined. */
export const bundledDir = join(harnessDir, 'generated/bundled');
/** The build released for dev-localhost. */
export const releaseDir = join(harnessDir, 'generated/released/dev-localhost');
/** The release as one artifact, which a page or the mock boots from. */
export const contractsArtifact = join(harnessDir, 'generated/contracts.json');
export const clientsDir = join(harnessDir, 'generated/clients');
/** The release's Postman collection, which the CLI's release-phase generator makes. */
export const postmanDir = join(releaseDir, 'generated/@codeforamerica/blueprint-cli');
export const schemasDir = join(harnessDir, 'generated/schemas');
export const explorerDir = join(harnessDir, 'generated/explorer');
