import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { curl } from '../../../src/lib/curl.js';

describe('curl', () => {
  it('puts query parameters one to a line with -G, as given, for curl to encode', () => {
    assert.equal(curl({ method: 'DELETE', url: 'https://x.test/a', query: [['q', 'name:"Ann Lee"']] }),
      "curl -X DELETE -G 'https://x.test/a' \\\n  --data-urlencode 'q=name:\"Ann Lee\"'");
  });

  it('keeps them in the URL, encoded, when there is a body, which -G would send as parameters too', () => {
    assert.equal(curl({ method: 'POST', url: 'https://x.test/a', query: [['dryRun', 'yes please'], ['id', '{{$request.query.id}}']], type: 'application/json', data: "'{}'" }),
      "curl -X POST 'https://x.test/a?dryRun=yes%20please&id={{$request.query.id}}' \\\n  -H 'Content-Type: application/json' \\\n  -d '{}'");
  });
});
