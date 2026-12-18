import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fillSample } from '../../../src/lib/fill-sample.js';

const CURL = {
  lang: 'curl',
  source: [
    "curl -G 'http://x.test/applications/{{$request.path.applicationId}}/members' \\",
    "  --data-urlencode 'q={{$request.query.q}}' \\",
    "  --data-urlencode 'limit={{$request.query.limit}}'",
  ].join('\n'),
};

const TS = {
  lang: 'TypeScript',
  source: [
    "const response = await intake.listMembers({",
    '  path: {',
    "    applicationId: '{{$request.path.applicationId}}',",
    '  },',
    '  query: {',
    "    q: '{{$request.query.q}}',",
    '    limit: {{$request.query.limit}},',
    '  },',
    '});',
  ].join('\n'),
};

const required = new Set(['path:applicationId']);

describe('fillSample', () => {
  it("fills each spot, escaped for where it goes in curl: a path's value encoded, a query's for curl to encode", () => {
    const filled = fillSample(CURL, { values: { 'path:applicationId': 'a b', 'query:q': "name:O'Brien", 'query:limit': '5' }, required });
    assert.equal(filled, [
      "curl -G 'http://x.test/applications/a%20b/members' \\",
      "  --data-urlencode 'q=name:O'\\''Brien' \\",
      "  --data-urlencode 'limit=5'",
    ].join('\n'));
  });

  it('drops the line of an optional parameter left empty, and the continuation before it when it was last', () => {
    const filled = fillSample(CURL, { values: { 'path:applicationId': 'a1', 'query:q': 'x' }, required });
    assert.equal(filled, "curl -G 'http://x.test/applications/a1/members' \\\n  --data-urlencode 'q=x'");
  });

  it("keeps a required parameter's spot when it's empty", () => {
    assert.match(fillSample(CURL, { values: {}, required }), /\{\{\$request\.path\.applicationId\}\}/);
  });

  it("adds curl's header lines after the first, continuing every line but the last", () => {
    const filled = fillSample({ lang: 'curl', source: "curl 'http://x.test/a'" }, { values: {}, required, headerLines: ["  -H 'X-Caller-Id: me'"] });
    assert.equal(filled, "curl 'http://x.test/a' \\\n  -H 'X-Caller-Id: me'");
  });

  it("fills TypeScript: a string's value escaped in its quotes, a number's bare, and an object left empty goes", () => {
    assert.equal(fillSample(TS, { values: { 'path:applicationId': "it's", 'query:limit': '5' }, required }), [
      "const response = await intake.listMembers({",
      '  path: {',
      "    applicationId: 'it\\'s',",
      '  },',
      '  query: {',
      '    limit: 5,',
      '  },',
      '});',
    ].join('\n'));
    assert.equal(fillSample({ lang: 'TypeScript', source: TS.source.replace(/ {2}path: \{\n.*\n {2}\},\n/, '') }, { values: {}, required }),
      'const response = await intake.listMembers();');
  });

  it('writes the body at its spot, escaped for curl, its lines after the first indented as its line is; or a mark there', () => {
    const sample = { lang: 'curl', source: "curl -X POST 'http://x.test/a' \\\n  -d '{{$request.body}}'" };
    assert.equal(fillSample(sample, { values: {}, required, body: '{\n  "name": "O\'Brien"\n}' }),
      "curl -X POST 'http://x.test/a' \\\n  -d '{\n    \"name\": \"O'\\''Brien\"\n  }'");
    assert.equal(fillSample(sample, { values: {}, required, bodyMark: '@' }), "curl -X POST 'http://x.test/a' \\\n  -d '@'");
  });

  it('puts values in as they are in a language it doesn\'t know', () => {
    assert.equal(fillSample({ lang: 'Python', source: "get('/a/{{$request.path.applicationId}}')" }, { values: { 'path:applicationId': "x'y" }, required }), "get('/a/x'y')");
  });
});
