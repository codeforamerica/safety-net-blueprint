#!/usr/bin/env node
/**
 * Release a build for one environment: the release step of the Twelve-Factor
 * App's build, release, run (https://12factor.net/build-release-run).
 *
 * blueprint-build is the build, once, the same for every environment. This
 * takes that build as it is and releases it for one environment with core's
 * applyEnvironment: the environment's overlay, if it has one, which changes
 * only how callers sign in, as Kustomize applies an environment's overlay to a
 * base; then its values for every `${VAR}` the build carried through, from an
 * env file, as Flux substitutes variables after an overlay; then the sign-in
 * every domain API requires. It never builds again. Core's release validates
 * the release and, when it passes, runs packages' release-phase generators;
 * this writes what it returns.
 *
 * Usage:
 *   blueprint-release --spec=./build --out=./released \
 *     --env-overlay=environments/production.yaml --env-variables=environments/production.env
 *
 * Flags:
 *   --spec           The build: a folder blueprint-build wrote (required)
 *   --out            Where to write the release (required; not the build's folder)
 *   --env-overlay    The environment's overlay (optional; repeatable, applied in order)
 *   --env-variables  The environment's values for the ${VAR}s: NAME=value lines (optional)
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, join, resolve } from 'path';
import yaml from 'js-yaml';
import { discover, load, release } from '@codeforamerica/blueprint-core';
import { parseFlags } from './lib/flags.js';

const FLAGS = {
  spec: { type: 'string' },
  out: { type: 'string' },
  'env-overlay': { type: 'string', multiple: true, default: [] },
  'env-variables': { type: 'string' },
  help: { type: 'boolean', short: 'h' },
};

function showHelp() {
  console.log(`
Release a build for one environment

Usage:
  blueprint-release --spec=<dir> --out=<dir> [--env-overlay=<file>] [--env-variables=<file>]

Flags:
  --spec=<dir>            The build: a folder blueprint-build wrote (required)
  --out=<dir>             Where to write the release (required; not the build)
  --env-overlay=<file>    The environment's overlay. It changes only how callers
                          sign in (the framework's components/security-schemes.yaml);
                          anything else is refused (optional; repeatable)
  --env-variables=<file>  The environment's values for the \${VAR}s, as
                          NAME=value lines; the process environment overrides a
                          name the file declares (optional)
  -h, --help              Show this help message

The overlay is applied, then every \${VAR} is filled in, in every document,
generated ones included; one that is a whole value takes its value's type, such
as a number. A \${VAR} with no value stops the release. Then every domain API
requires the release's sign-in. The build is copied to --out, the documents the
release changes are written over their copies, and the build is never built
again. When the release passes validation, installed packages' release-phase
generators run, and the files they return are written under --out.
`);
}

function main() {
  const options = parseFlags(FLAGS);
  if (options.help) { showHelp(); process.exit(0); }

  if (!options.spec) { console.error('Error: --spec is required'); process.exit(1); }
  if (!options.out) { console.error('Error: --out is required'); process.exit(1); }

  const buildDir = resolve(options.spec);
  const outDir = resolve(options.out);
  if (!existsSync(buildDir) || !statSync(buildDir).isDirectory()) {
    console.error(`Error: The build is not a folder: ${buildDir}`);
    process.exit(1);
  }
  // The build stays as it was, for the next environment's release.
  if (outDir === buildDir) {
    console.error('Error: --out has to be a folder other than the build.');
    process.exit(1);
  }

  const overlays = options['env-overlay'].map((overlayPath) => {
    const file = resolve(overlayPath);
    if (!existsSync(file) || !statSync(file).isFile()) {
      console.error(`Error: Environment overlay is not a file: ${file}`);
      process.exit(1);
    }
    console.log(`Environment overlay: ${file}`);
    return load({ path: file, relativePath: basename(file) }).content;
  });

  const envFile = options['env-variables'] ? readEnvFile(options['env-variables']) : '';

  console.log(`Build:   ${buildDir}`);
  console.log(`Output:  ${outDir}`);

  const built = discover(buildDir).map(load);
  let released;
  try {
    // The process environment overrides a value the env file declares.
    released = release(built, { overlays, envFile, env: process.env });
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
  for (const warning of released.warnings) console.log(`  ! ${warning}`);

  const { validation } = released;
  console.log('');
  console.log(validation.report);
  // A release is what runs, so one with any error is written not at all.
  const errors = validation.results.flatMap((result) => result.errors);
  if (errors.length) {
    console.error(`\n${errors.length} validation error(s) — see the report above. Nothing was released.`);
    process.exit(1);
  }

  // Everything the build wrote, then the documents the environment changed.
  rmSync(outDir, { recursive: true, force: true });
  cpSync(buildDir, outDir, { recursive: true });
  const before = new Map(built.map((doc) => [doc.relativePath, JSON.stringify(doc.content)]));
  let changed = 0;
  for (const doc of released.docs) {
    if (before.get(doc.relativePath) === JSON.stringify(doc.content)) continue;
    const file = join(outDir, doc.relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, yaml.dump(doc.content, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }));
    changed++;
  }
  console.log(`\nReleased: ${changed} document(s) changed, the rest as built.`);

  // What packages' release-phase generators add, each package's under its
  // own folder.
  for (const { path: filePath, content, encoding } of released.files) {
    mkdirSync(dirname(join(outDir, filePath)), { recursive: true });
    writeFileSync(join(outDir, filePath), encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  }
  if (released.files.length > 0) console.log(`Generators wrote ${released.files.length} file(s) in ${outDir}`);
}

/** The env file's text; core's release reads its NAME=value lines. */
function readEnvFile(path) {
  const file = resolve(path);
  if (!existsSync(file)) {
    console.error(`Error: Env file does not exist: ${file}`);
    process.exit(1);
  }
  console.log(`Env file: ${file}`);
  return readFileSync(file, 'utf8');
}

main();
