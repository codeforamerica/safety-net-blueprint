/**
 * Run all mock server tests
 * Run with: node tests/run-tests.js
 *
 * Options:
 *   --unit         Run only unit tests (default)
 *   --integration  Run only integration tests (requires mock server to be running)
 *   --functional   Run only functional tests (resolve + generate + server start/stop)
 *   --all          Run unit, integration, and functional tests
 */

import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { basename, dirname, join, resolve, sep } from 'path';
import { readdirSync, existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { startMockServer, stopServer, isServerRunning } from '../cli/server.js';
import { setupFunctional, startFunctionalServer, stopFunctionalServer } from './functional/setup.js';
import { environmentName } from '../../blueprint-cli/scripts/lib/environments.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Discover all test files in unit/ and integration/ directories
const unitDir = join(__dirname, 'unit');
const unitTestFiles = readdirSync(unitDir)
  .filter(file => file.endsWith('.test.js'))
  .map(file => join('unit', file));

const integrationDir = join(__dirname, 'integration');
const integrationTestFiles = readdirSync(integrationDir)
  .filter(file => file.endsWith('.test.js') || file.endsWith('.test.ts'))
  .map(file => join('integration', file));

const postmanDir = join(__dirname, 'integration', 'postman');
const postmanTestFiles = existsSync(postmanDir)
  ? readdirSync(postmanDir)
      .filter(file => file.endsWith('.test.js') || file.endsWith('.test.ts'))
      .map(file => join('integration', 'postman', file))
  : [];
const postmanCollections = existsSync(postmanDir)
  ? readdirSync(postmanDir)
      .filter(file => file.endsWith('.json'))
      .map(file => join('integration', 'postman', file))
  : [];

const functionalDir = join(__dirname, 'functional');
const functionalTestFiles = existsSync(functionalDir)
  ? readdirSync(functionalDir)
      .filter(file => file.endsWith('.test.ts') || file.endsWith('.test.js'))
      .map(file => join('functional', file))
  : [];

const args = process.argv.slice(2);

// Which store the servers this runner boots should use. Passed through rather
// than read from the environment, so a run says on its own command line what it
// exercised.
const storeArg = args.find((a) => a.startsWith('--store='));
const storeKind = storeArg ? storeArg.split('=')[1] : null;

// `--list` prints every test file this runner would execute, one per line, and
// exits. It is how tests/check-test-discovery.js verifies that nothing on disk
// is missed: the runner answers for itself rather than the check duplicating
// the discovery above and drifting from it.
if (args.includes('--list')) {
  for (const file of [
    ...unitTestFiles,
    ...integrationTestFiles,
    ...postmanTestFiles,
    ...functionalTestFiles,
  ]) {
    console.log(file.split(sep).join('/'));
  }
  process.exit(0);
}

const contractsArg    = args.find(a => a.startsWith('--contracts='));
const rawContractsArg = args.find(a => a.startsWith('--raw-contracts='));
const envArg          = args.find(a => a.startsWith('--env-variables='));
const seedArg         = args.find(a => a.startsWith('--seed='));
const fixturesArg     = args.find(a => a.startsWith('--fixtures='));
const contractsDir    = contractsArg    ? resolve(process.cwd(), contractsArg.slice('--contracts='.length))       : null;
const rawContractsDir = rawContractsArg ? resolve(process.cwd(), rawContractsArg.slice('--raw-contracts='.length)) : null;
const envFile         = envArg          ? resolve(process.cwd(), envArg.slice('--env-variables='.length))          : null;
// Unit tests always use tests/fixtures as the default seed and fixtures dir
const defaultUnitFixturesDir = join(__dirname, 'fixtures');
const seedDir         = seedArg         ? resolve(process.cwd(), seedArg.slice('--seed='.length))         : defaultUnitFixturesDir;
const fixturesDir     = fixturesArg     ? resolve(process.cwd(), fixturesArg.slice('--fixtures='.length)) : defaultUnitFixturesDir;
const runUnit        = args.includes('--unit') || args.includes('--all') || args.length === 0;
const runIntegration = args.includes('--integration') || args.includes('--all');
const runFunctional  = args.includes('--functional') || args.includes('--all');
const doStop         = args.includes('--stop');

async function runTest(testFile, extraArgs = []) {
  return new Promise((resolve, reject) => {
    const testPath = join(__dirname, testFile);
    console.log(`\n${'='.repeat(70)}`);
    console.log(`Running: ${testFile}`);
    console.log('='.repeat(70));

    const isTs = testFile.endsWith('.ts');
    const tsxLocal = join(__dirname, '..', 'node_modules', '.bin', 'tsx');
    const tsxRoot = join(__dirname, '..', '..', '..', 'node_modules', '.bin', 'tsx');
    const tsxBin = existsSync(tsxLocal) ? tsxLocal : tsxRoot;
    const runner = isTs ? tsxBin : 'node';
    // tsx is run without --test: node:test's describe/it/before work as a
    // standalone script, and this lets extra args land in process.argv rather
    // than being misinterpreted as test file patterns by the Node.js test
    // runner orchestrator.
    const runnerArgs = [testPath, ...extraArgs];
    const proc = spawn(runner, runnerArgs, {
      stdio: 'inherit',
      shell: !isTs && process.platform === 'win32',
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(true);
      } else {
        reject(new Error(`Test ${testFile} failed with exit code ${code}`));
      }
    });

    proc.on('error', (error) => {
      reject(error);
    });
  });
}

const TEST_TIMEOUT_MS = 5 * 60 * 1000;   // 5 minutes per test file
const SETUP_TIMEOUT_MS = 3 * 60 * 1000;  // 3 minutes for resolve/generate steps

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runPostmanCollection(collectionFile) {
  return new Promise((resolve, reject) => {
    const collectionPath = join(__dirname, collectionFile);
    console.log(`\n${'='.repeat(70)}`);
    console.log(`Running Postman collection: ${collectionFile}`);
    console.log('='.repeat(70));

    const proc = spawn('npx', ['newman', 'run', collectionPath, '--reporters', 'cli'], {
      stdio: 'inherit',
      shell: true
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(true);
      } else {
        reject(new Error(`Postman collection ${collectionFile} failed with exit code ${code}`));
      }
    });

    proc.on('error', (error) => {
      reject(error);
    });
  });
}

const resolveScript = resolve(__dirname, '..', '..', 'blueprint-cli', 'scripts', 'build.js');
const releaseScript = resolve(__dirname, '..', '..', 'blueprint-cli', 'scripts', 'release.js');

/** Run a CLI script, rejecting when it fails. */
const runScript = (script, scriptArgs) => new Promise((res, rej) => {
  const proc = spawn('node', [script, ...scriptArgs], { stdio: 'inherit', shell: false });
  proc.on('close', code => code === 0 ? res() : rej(new Error(`${script} failed with exit code ${code}`)));
  proc.on('error', rej);
});

/**
 * Build the raw contracts and release the build into --contracts, with the
 * env file --env-variables names, as `npm run build` and `npm run release:local`
 * do: the mock runs a release, never a build. blueprint-release writes a
 * release into a folder named for its environment, so --contracts is that
 * folder, and the release goes in the folder holding it.
 */
async function resolveContracts() {
  console.log('Building and releasing contracts...');
  // --raw-contracts names a contract set, the same as --contracts. Callers
  // point it at src/ rather than the package root, which is the root
  // `npm run build` uses: the package root would sweep the package's
  // tests/ into the set, where they are validated as contracts and fail.
  const specDir = rawContractsDir;
  if (!envFile) throw new Error('--raw-contracts needs --env-variables: the release is named for its environment.');
  const name = environmentName(envFile);
  if (name !== basename(contractsDir)) {
    throw new Error(`--contracts is ${contractsDir}, but the release of ${envFile} is named ${name}: name the folder ${name}.`);
  }
  const buildDir = mkdtempSync(join(tmpdir(), 'mock-integration-build-'));
  try {
    await runScript(resolveScript, [`--spec=${specDir}`, `--overlay=${join(specDir, 'overlays')}`, `--out=${buildDir}`]);
    await runScript(releaseScript, [`--spec=${buildDir}`, `--out=${dirname(contractsDir)}`, `--env-variables=${envFile}`]);
  } finally {
    rmSync(buildDir, { recursive: true, force: true });
  }
}

async function runAllTests() {
  console.log('Mock Server Test Suite');
  console.log('='.repeat(70));

  if (runUnit) console.log(`  Unit:        ${unitTestFiles.length} test(s)`);
  if (runIntegration) console.log(`  Integration: ${integrationTestFiles.length} test(s), ${postmanTestFiles.length} Postman test(s), ${postmanCollections.length} Postman collection(s)`);
  if (runFunctional) console.log(`  Functional:  ${functionalTestFiles.length} test(s)`);

  let passed = 0;
  let failed = 0;
  const failedTests = [];

  let integrationServerStarted = false;
  let functionalServerStarted = false;

  async function bail(label, error) {
    failed++;
    failedTests.push(label);
    console.error(`\n✗ ${label} failed: ${error.message}`);
    console.error('\nStopping — fix the failure above before continuing.');
    console.error(`  ✗ ${label}`);
    if (integrationServerStarted && doStop) await stopServer(false).catch(() => {});
    if (functionalServerStarted) await stopFunctionalServer().catch(() => {});
    process.exit(1);
  }

  // Run build pipelines before starting any servers.
  // When both integration and functional are needed, run both build pipelines
  // concurrently — they write to different output dirs and are fully independent.
  if (runIntegration && runFunctional) {
    console.log('\nRunning build pipelines in parallel...');
    await Promise.all([
      withTimeout(resolveContracts(), SETUP_TIMEOUT_MS, 'resolveContracts'),
      withTimeout(setupFunctional(), SETUP_TIMEOUT_MS, 'setupFunctional'),
    ]).catch(err => bail('build pipelines', err));
  } else if (runIntegration) {
    await withTimeout(resolveContracts(), SETUP_TIMEOUT_MS, 'resolveContracts')
      .catch(err => bail('resolveContracts', err));
  } else if (runFunctional) {
    await withTimeout(setupFunctional(), SETUP_TIMEOUT_MS, 'setupFunctional')
      .catch(err => bail('setupFunctional', err));
  }

  // Run unit tests
  if (runUnit) {
    console.log('\n📋 Unit Tests');
    console.log('-'.repeat(70));
    const unitArgs = [
      ...(seedDir     ? [`--seed=${seedDir}`]         : []),
      ...(fixturesDir ? [`--fixtures=${fixturesDir}`] : []),
    ];
    for (const testFile of unitTestFiles) {
      await withTimeout(runTest(testFile, unitArgs), TEST_TIMEOUT_MS, testFile)
        .then(() => passed++)
        .catch(err => bail(testFile, err));
    }
  }

  // Run functional tests if requested
  if (runFunctional) {
    console.log('\n🧪 Functional Tests');
    console.log('-'.repeat(70));

    console.log('Starting functional server...');
    await startFunctionalServer(storeKind);
    functionalServerStarted = true;
    await new Promise(res => setTimeout(res, 1500));
    console.log('Functional server started\n');

    for (const testFile of functionalTestFiles) {
      await withTimeout(runTest(testFile), TEST_TIMEOUT_MS, testFile)
        .then(() => passed++)
        .catch(err => bail(testFile, err));
    }

    await stopFunctionalServer();
  }

  // Run integration tests if requested
  if (runIntegration) {
    console.log('\n🔗 Integration Tests');
    console.log('-'.repeat(70));

    // Start the mock server once for all integration and Postman tests.
    // Individual test files check isServerRunning() and skip startup when
    // the server is already available, so teardownServer() is a no-op for them.
    const integrationContractsDir = contractsDir;
    const integrationSeedDir = null;
    const integrationAlreadyRunning = await isServerRunning().catch(() => false);
    if (!integrationAlreadyRunning) {
      console.log('Starting mock server...');
      await startMockServer([integrationContractsDir], integrationSeedDir, storeKind);
      await new Promise(res => setTimeout(res, 1500));
      integrationServerStarted = true;
      console.log('Mock server started\n');
    }

    for (const testFile of integrationTestFiles) {
      await withTimeout(runTest(testFile), TEST_TIMEOUT_MS, testFile)
        .then(() => passed++)
        .catch(err => bail(testFile, err));
    }

    if (postmanTestFiles.length > 0 || postmanCollections.length > 0) {
      console.log('\n📮 Postman Tests');
      console.log('-'.repeat(70));

      for (const testFile of postmanTestFiles) {
        await withTimeout(runTest(testFile), TEST_TIMEOUT_MS, testFile)
          .then(() => passed++)
          .catch(err => bail(testFile, err));
      }

      for (const collectionFile of postmanCollections) {
        await withTimeout(runPostmanCollection(collectionFile), TEST_TIMEOUT_MS, collectionFile)
          .then(() => passed++)
          .catch(err => bail(collectionFile, err));
      }
    }

    if (integrationServerStarted && doStop) await stopServer(false);
    integrationServerStarted = false;
  }

  // Summary
  console.log('\n' + '='.repeat(70));
  console.log('Test Suite Summary');
  console.log('='.repeat(70));
  console.log(`Total tests: ${passed + failed}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  
  if (failedTests.length > 0) {
    console.log(`\nFailed tests:`);
    failedTests.forEach(test => console.log(`  - ${test}`));
  }
  
  if (failed > 0) {
    process.exit(1);
  } else {
    console.log('\n✓ All tests passed!');
    process.exit(0);
  }
}

runAllTests().catch(error => {
  console.error('Test runner error:', error);
  process.exit(1);
});

