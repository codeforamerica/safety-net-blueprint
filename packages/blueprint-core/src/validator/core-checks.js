#!/usr/bin/env node
/**
 * Core's own checks across the contract set, as a validator like any
 * package's (defs/validators.yaml): it reads the Input as JSON on stdin and
 * writes the Output as JSON on stdout. validators.js runs it for every
 * validate, through the same runner as packages' validators. Like any
 * validator, it may read more than its input: unpublishedFiles reads each
 * package's package.json.
 */

import { duplicateRoutes } from './route-validator.js';
import { duplicateResources } from './resource-validator.js';
import { duplicateOperationIds } from './operation-id-validator.js';
import { polymorphicReferenceErrors } from './polymorphic-validator.js';
import { duplicateDomainIds } from './domain-id-validator.js';
import { duplicateUrls } from './url-validator.js';
import { unpublishedFiles } from './package-files-validator.js';
import { packageSettings } from './package-settings-validator.js';

const CHECKS = [
  duplicateRoutes,
  duplicateResources,
  duplicateOperationIds,
  polymorphicReferenceErrors,
  duplicateDomainIds,
  duplicateUrls,
  unpublishedFiles,
  packageSettings,
];

// Read stdin as a stream: a synchronous read of a pipe can wait forever for
// its end under load, which Node's documentation warns of.
let input = '';
for await (const chunk of process.stdin) input += chunk;
// The Docs exactly as every validator reads them: plain data, nothing rebuilt.
// And what core reads out of the whole set, as every validator reads it.
const { docs, extracts } = JSON.parse(input);
process.stdout.write(JSON.stringify(CHECKS.flatMap((check) => check({ docs, extracts }))));
