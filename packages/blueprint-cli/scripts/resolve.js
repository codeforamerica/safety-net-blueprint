#!/usr/bin/env node
/**
 * blueprint-resolve: blueprint-build's former name, kept for one release so
 * scripts that call it keep working.
 *
 * @deprecated Use blueprint-build. blueprint-resolve will be removed in a
 *   future minor version.
 */

import { main } from './build.js';
import { warnDeprecated } from './lib/flags.js';

warnDeprecated('blueprint-resolve', 'blueprint-build, which takes the same flags');
main().catch((error) => {
  console.error('Error:', error.message);
  process.exit(1);
});
