#!/usr/bin/env node
/**
 * Validate built contracts.
 *
 * One pass over the document set. Every check lives in blueprint-core's
 * validate(), which needs the whole collection anyway — a state machine's
 * references resolve against schemas in other documents, annotations cite
 * registry entries declared elsewhere, and AJV must register every schema
 * before any document is checked against a sibling's $id.
 *
 * This previously spawned five validator subprocesses, each re-reading and
 * re-parsing the entire directory.
 *
 * An environment's routing is checked when it's released (blueprint-release).
 *
 * Usage: blueprint-validate --spec=<dir>
 *
 * --spec is a build or a release.
 */

import { resolve } from 'path';
import { discover, load, validate } from '@codeforamerica/blueprint-core';
import { parseFlags } from './lib/flags.js';

function parseArgs() {
  const flags = parseFlags({
    spec: { type: 'string' },
    brief: { type: 'boolean', short: 'b', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  });
  return { specDir: flags.spec ?? null, brief: flags.brief, help: flags.help };
}

function main() {
  const options = parseArgs();

  if (options.help) {
    console.log('Contract Validator\n');
    console.log('Usage: blueprint-validate --spec=<dir>\n');
    console.log('Options:');
    console.log('  --spec=<dir>      A build or a release to check (required)');
    console.log('  -b, --brief       Print counts only, not each finding');
    process.exit(0);
  }

  if (!options.specDir) {
    console.error('Error: --spec is required');
    process.exit(1);
  }

  const specDir = resolve(options.specDir);

  console.log('='.repeat(70));
  console.log('Contract Validator');
  console.log('='.repeat(70));
  console.log(`\n  Contracts: ${specDir}\n`);

  const docs = discover(specDir).map(load);

  if (docs.length === 0) {
    console.error('No contract documents found.');
    process.exit(1);
  }

  const { ok, results, report } = validate(docs);

  if (options.brief) {
    const errors = results.reduce((n, r) => n + r.errors.length, 0);
    const warnings = results.reduce((n, r) => n + r.warnings.length, 0);
    console.log(`  ${results.length} documents — ${errors} error(s), ${warnings} warning(s)`);
  } else {
    console.log(report);
  }

  console.log(ok ? '\n✓ All validations passed\n' : '\n✗ Validation failed\n');
  process.exit(ok ? 0 : 1);
}

try {
  main();
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}
