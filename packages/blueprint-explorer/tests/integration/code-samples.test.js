/**
 * The code samples generators, run as a build runs them: given the set as
 * JSON, each returns an overlay for each OpenAPI document, adding its sample
 * to each operation's x-codeSamples.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { load } from '@codeforamerica/blueprint-core';

const here = dirname(fileURLToPath(import.meta.url));

/** An API with one operation of each kind the samples write differently. */
const API = {
  openapi: '3.1.0',
  info: { title: 'Intake', version: '1', 'x-domain': 'intake-review' },
  servers: [{ url: '${INTAKE_REVIEW_URL}' }],
  paths: {
    '/applications': {
      get: {
        operationId: 'listApplications',
        parameters: [
          { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/Status' } },
          { $ref: '#/components/parameters/Office' },
        ],
        responses: { 200: { description: 'OK' } },
      },
    },
    '/applications/{applicationId}': {
      parameters: [{ name: 'applicationId', in: 'path', required: true, schema: { type: 'string' } }],
      patch: {
        operationId: 'updateApplication',
        requestBody: { content: { 'application/merge-patch+json': { schema: { type: 'object' } } } },
        responses: { 200: { description: 'OK' } },
      },
      delete: { responses: { 204: { description: 'Gone' } } },
    },
    '/applications/stream': {
      get: {
        operationId: 'streamApplications',
        responses: { 200: { description: 'Each change', content: { 'text/event-stream': { schema: { type: 'string' } } } } },
      },
    },
  },
  components: { schemas: { Status: { type: 'string', enum: ['draft', 'submitted'] } }, parameters: { Office: { name: 'X-Office', in: 'header', required: true, schema: { type: 'string' } } } },
};

/** What a generator returns for a set of this one document. */
function run(name) {
  const docs = [load({ path: '/set/intake-openapi.yaml', relativePath: 'intake-openapi.yaml', url: 'https://example.org/intake-openapi.yaml', content: API })];
  const result = spawnSync(process.execPath, [resolve(here, `../../generators/${name}.js`)], { encoding: 'utf8', input: JSON.stringify({ docs, extracts: {}, settings: {} }) });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

/** The samples an overlay adds to one operation. */
const samplesOf = (overlay, target) => overlay.actions.find((a) => a.target === target)?.update['x-codeSamples'];

describe('the curl samples generator', () => {
  it('returns one overlay for each OpenAPI document, naming it by its URL', () => {
    const files = run('curl-samples');
    assert.deepEqual(files.map((f) => f.path), ['intake-openapi-curl-samples.yaml']);
    assert.equal(yaml.load(files[0].content).extends, 'https://example.org/intake-openapi.yaml');
  });

  it('writes every query and header parameter as a spot, optional ones too, its own and those it refers to', () => {
    const overlay = yaml.load(run('curl-samples')[0].content);
    assert.deepEqual(samplesOf(overlay, "$.paths['/applications'].get"), [{
      lang: 'curl',
      source: "curl -G '${INTAKE_REVIEW_URL}/applications' \\\n  --data-urlencode 'q={{$request.query.q}}' \\\n  --data-urlencode 'limit={{$request.query.limit}}' \\\n  --data-urlencode 'status={{$request.query.status}}' \\\n  -H 'X-Office: {{$request.header.X-Office}}'",
    }]);
  });

  it("writes a path parameter of the path item, and the body, in the operation's content type", () => {
    const overlay = yaml.load(run('curl-samples')[0].content);
    assert.deepEqual(samplesOf(overlay, "$.paths['/applications/{applicationId}'].patch"), [{
      lang: 'curl',
      source: "curl -X PATCH '${INTAKE_REVIEW_URL}/applications/{{$request.path.applicationId}}' \\\n  -H 'Content-Type: application/merge-patch+json' \\\n  -d '{{$request.body}}'",
    }]);
  });
});

describe('the TypeScript samples generator', () => {
  it("calls the operation's function in its domain's namespace, with every parameter as a spot, a string's in quotes, and a constant's values beside it", () => {
    const overlay = yaml.load(run('typescript-samples')[0].content);
    assert.deepEqual(samplesOf(overlay, "$.paths['/applications'].get"), [{
      lang: 'TypeScript',
      source: `import { intakeReview } from 'PATH_TO_CLIENT';

const response = await intakeReview.listApplications({
  query: {
    q: '{{$request.query.q}}',
    limit: {{$request.query.limit}},
    status: '{{$request.query.status}}', // intakeReview.Status: 'draft' | 'submitted'
  },
  headers: {
    'X-Office': '{{$request.header.X-Office}}',
  },
});`,
    }]);
  });

  it('passes the body as the JSON it is', () => {
    const overlay = yaml.load(run('typescript-samples')[0].content);
    assert.match(samplesOf(overlay, "$.paths['/applications/{applicationId}'].patch")[0].source, /path: \{\n {4}applicationId: '\{\{\$request\.path\.applicationId\}\}',\n {2}\},\n {2}body: \{\{\$request\.body\}\},/);
  });

  it('reads a stream of Server-Sent Events as the client returns it, each event as it arrives', () => {
    const overlay = yaml.load(run('typescript-samples')[0].content);
    assert.equal(samplesOf(overlay, "$.paths['/applications/stream'].get")[0].source, `import { intakeReview } from 'PATH_TO_CLIENT';

const { stream } = await intakeReview.streamApplications();
for await (const event of stream) {
  console.log(event); // each event, as it arrives
}`);
  });

  it('writes none for an operation without an operationId, which the client has no function for', () => {
    const overlay = yaml.load(run('typescript-samples')[0].content);
    assert.equal(samplesOf(overlay, "$.paths['/applications/{applicationId}'].delete"), undefined);
  });
});
