#!/usr/bin/env node
/**
 * Release a build for its environments: the release step of the Twelve-Factor
 * App's build, release, run (https://12factor.net/build-release-run).
 *
 * blueprint-build is the build, once, the same for every environment. This
 * takes that build as it is and releases it for each environment it's given,
 * with core's release: the environment's overlays, which change only how
 * callers sign in, as Kustomize applies an environment's overlay to a base;
 * then its values for every `${VAR}` the build carried through, from its env
 * file, as Flux substitutes variables after an overlay. It never builds again.
 * Core's release validates each release and, when it passes, runs packages'
 * release-phase generators.
 *
 * Each release goes in a folder of its environment's name under --out
 * (lib/environments.js says how an environment is named), with the
 * environment's config beside its contracts, in config/: its routing, with
 * the adapters it names bundled, and any other config file it has
 * (lib/release-config.js). Its manifest is the build's, which names the
 * build's digest, with the environment's name, so whatever takes several
 * releases can tell they're of one build.
 *
 * Usage:
 *   blueprint-release --spec=./build --out=./release --environment=environments/production
 *   blueprint-release --spec=./build --out=./release \
 *     --env-variables=production.env --env-overlay=sign-in.yaml --routing=routing.yaml --config=portal.yaml
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { dirname, join, resolve, sep } from 'path';
import yaml from 'js-yaml';
import { discover, load, release } from '@codeforamerica/blueprint-core';
import { parseFlags } from './lib/flags.js';
import { environmentsOf } from './lib/environments.js';
import { writeConfig, CONFIG } from './lib/release-config.js';

const FLAGS = {
  spec: { type: 'string' },
  out: { type: 'string' },
  environment: { type: 'string', multiple: true, default: [] },
  'env-overlay': { type: 'string', multiple: true, default: [] },
  'env-variables': { type: 'string' },
  routing: { type: 'string' },
  config: { type: 'string', multiple: true, default: [] },
  help: { type: 'boolean', short: 'h' },
};

function showHelp() {
  console.log(`
Release a build for its environments

Usage:
  blueprint-release --spec=<dir> --out=<dir> --environment=<dir> [--environment=<dir>...]
  blueprint-release --spec=<dir> --out=<dir> --env-variables=<file> [--env-overlay=<file>...]
                    [--routing=<file>] [--config=<file>...]

Flags:
  --spec=<dir>            The build: a folder blueprint-build wrote (required)
  --out=<dir>             Where the releases go, each in a folder of its
                          environment's name (required; not the build)
  --environment=<dir>     An environment's folder: its values in .env, each
                          OpenAPI Overlay document in it an overlay, its
                          routing.yaml where its calls go, and any other file
                          config to carry. Named after the folder. Repeatable
  --env-variables=<file>  One environment's values for the \${VAR}s, as
                          NAME=value lines. Named after the file: production.env
                          or .env.production is production; a plain .env, its
                          folder's name
  --env-overlay=<file>    That environment's overlay (repeatable, applied in order)
  --routing=<file>        That environment's routing (blueprint-core's
                          schemas/routing-schema.yaml)
  --config=<file>         Another config file of that environment's, such as a
                          tool's settings for it (repeatable)
  -h, --help              Show this help message

An overlay changes only how callers sign in (the framework's
components/security-schemes.yaml); anything else is refused. Every \${VAR} is
then filled in, in every document, generated ones included; one that is a
whole value takes its value's type, such as a number. A \${VAR} with no value
stops the release; the process environment overrides a name the env file
declares. Then every domain API requires the release's sign-in. Each release is
the build, copied, with the documents the environment changes written over
their copies, but what the build's generators made for people (its dist), and
the build is never built again. When a release passes validation, installed
packages' release-phase generators run and write in its
dist. The environment's routing, checked against the release, the modules it
names, each bundled with what it imports, and its other config files go in
the release's config/, where whatever runs the release finds them.
`);
}

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

/** A manifest's contents, or {} when the folder has none. */
function manifestOf(dir) {
  const path = join(dir, '.blueprint/manifest.yaml');
  return existsSync(path) ? yaml.load(readFileSync(path, 'utf8')) ?? {} : {};
}

/** Write a generator's files under a folder, a binary one decoded. */
function writeFiles(dir, files) {
  for (const { path, content, encoding } of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), encoding === 'base64' ? Buffer.from(content, 'base64') : content);
  }
}

async function main() {
  const options = parseFlags(FLAGS);
  if (options.help) { showHelp(); process.exit(0); }

  if (!options.spec) fail('--spec is required');
  if (!options.out) fail('--out is required');

  const buildDir = resolve(options.spec);
  const outDir = resolve(options.out);
  if (!existsSync(buildDir) || !statSync(buildDir).isDirectory()) fail(`The build is not a folder: ${buildDir}`);
  // The build stays as it was, for the next environment's release.
  if (outDir === buildDir || buildDir.startsWith(`${outDir}${sep}`) || outDir.startsWith(`${buildDir}${sep}`)) {
    fail('--out has to be a folder apart from the build, neither inside it nor holding it.');
  }

  let environments;
  try {
    environments = environmentsOf({
      environment: options.environment, envVariables: options['env-variables'], envOverlay: options['env-overlay'],
      routing: options.routing, config: options.config,
    });
  } catch (error) {
    fail(error.message);
  }

  console.log(`Build:   ${buildDir}`);
  console.log(`Output:  ${outDir}`);

  const built = discover(buildDir).map(load);
  const manifest = manifestOf(buildDir);
  const forPeople = manifest.dist ? resolve(buildDir, manifest.dist) : null;

  for (const environment of environments) {
    console.log(`\nEnvironment: ${environment.name} (${environment.from})`);
    let released;
    try {
      // The process environment overrides a value the env file declares.
      // Its routing is released with it, and checked against what's released.
      const routing = environment.routing ? yaml.load(readFileSync(environment.routing, 'utf8')) : undefined;
      released = release(built, { overlays: environment.overlays, envFile: environment.envFile, env: process.env, routing });
    } catch (error) {
      fail(error.message);
    }
    for (const warning of released.warnings) console.log(`  ! ${warning}`);

    const { validation } = released;
    console.log('');
    console.log(validation.report);
    // A release is what runs, so one with any error is written not at all.
    const errors = validation.results.flatMap((result) => result.errors);
    if (errors.length) fail(`${errors.length} validation error(s) in ${environment.name} — see the report above. It was not released.`);

    // Everything the build wrote but what its generators made for people,
    // then the documents the environment changed, and a manifest that also
    // names the environment.
    const releaseDir = join(outDir, environment.name);
    rmSync(releaseDir, { recursive: true, force: true });
    cpSync(buildDir, releaseDir, { recursive: true, filter: (source) => source !== forPeople });
    const before = new Map(built.map((doc) => [doc.relativePath, JSON.stringify(doc.content)]));
    let changed = 0;
    for (const doc of released.docs) {
      if (before.get(doc.relativePath) === JSON.stringify(doc.content)) continue;
      const file = join(releaseDir, doc.relativePath);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, yaml.dump(doc.content, { lineWidth: -1, noRefs: true, quotingType: '"', forceQuotes: false }));
      changed++;
    }
    let config;
    try {
      config = await writeConfig(environment, released.docs, releaseDir);
    } catch (error) {
      rmSync(releaseDir, { recursive: true, force: true });
      fail(error.message);
    }
    writeFileSync(join(releaseDir, '.blueprint/manifest.yaml'), `# Written by blueprint-release. Don't edit.\n${yaml.dump({
      ...manifest, environment: environment.name, ...(config.length ? { config: CONFIG } : {}),
    }, { lineWidth: -1 })}`);
    console.log(`\nReleased ${environment.name}: ${changed} document(s) changed, the rest as built${config.length ? `; config: ${config.join(', ')}` : ''}.`);

    // What packages' release-phase generators add, in the release's dist.
    writeFiles(releaseDir, released.files);
    if (released.files.length > 0) console.log(`Generators wrote ${released.files.length} file(s) in ${releaseDir}`);
  }
}

await main();
