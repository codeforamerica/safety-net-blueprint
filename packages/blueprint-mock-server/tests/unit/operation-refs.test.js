/**
 * The mock finds an operation by what names it, as core does.
 *
 * An operationId is unique in the set, so a step's call or a suggestion's
 * proposed call finds its operation by the id alone; one two documents
 * declare, which validation reports, finds nothing. An Arazzo step qualified
 * by its source finds the operation in that source's document, not wherever
 * the id first appears.
 *
 * Against the harness contracts, with eligibility given an operation whose id
 * intake already has.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extract } from '@codeforamerica/blueprint-core';
import { apiSpecsFromDocs } from '../../src/spec-loader.js';
import { operationsOf } from '../../src/operation-calls.js';
import { operationIndex } from '../../src/arazzo.js';
import { contractsArtifact } from '@codeforamerica/blueprint-harness/paths.js';

const artifact = JSON.parse(readFileSync(contractsArtifact, 'utf8'));
const eligibility = artifact.docs.find((d) => d.relativePath === 'domains/eligibility/eligibility-openapi.yaml');
// intake declares getApplicationSummary at /applications/{applicationId}/summary.
eligibility.content.paths['/summary'] = { get: { operationId: 'getApplicationSummary', responses: { 200: { description: 'OK' } } } };
const docs = extract(artifact, 'docs');

describe('a call to an operation', () => {
  const operations = operationsOf(apiSpecsFromDocs(docs));

  test('by an id one API has finds it', () => {
    assert.equal(operations.get('submitApplication').path, '/intake/applications/{applicationId}/submit');
  });

  test('by an id two documents declare finds nothing, and says which', () => {
    assert.equal(operations.get('getApplicationSummary'), undefined);
    assert.match(operations.whyNot('getApplicationSummary'),
      /^"getApplicationSummary" names more than one operation \(.*eligibility.*, .*intake.*\); give each its own operationId\.$/);
  });

  test('by an id nothing has says so', () => {
    assert.equal(operations.whyNot('nope'), 'No operation in the contract set has the operationId "nope".');
  });
});

describe('an Arazzo step\'s operation', () => {
  const index = operationIndex(docs);

  test('qualified by its source is looked for in that source\'s document', () => {
    assert.equal(index.get('intake-openapi.yaml#getApplicationSummary').path, '/intake/applications/{applicationId}/summary');
    assert.equal(index.get('eligibility-openapi.yaml#getApplicationSummary').path, '/eligibility/summary');
  });

  test('by a bare id is found only when one API has it', () => {
    assert.equal(index.get('submitApplication').path, '/intake/applications/{applicationId}/submit');
    assert.equal(index.get('getApplicationSummary'), undefined);
  });
});
