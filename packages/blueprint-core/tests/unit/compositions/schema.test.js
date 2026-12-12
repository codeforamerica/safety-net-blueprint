/**
 * Unit tests for the domain compositions schema.
 * Validates structural correctness by running inline fixtures through the JSON Schema.
 * Cross-artifact semantic checks (bind field validation, resource existence) are
 * tested in the build pipeline integration tests.
 * Smoke tests against real safety-net-contracts files live in blueprint-cli/tests/compositions-schema.test.js.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const __dirname = dirname(fileURLToPath(import.meta.url));
const contractsRoot = join(__dirname, '../../../');
const schemaPath = join(contractsRoot, 'base-contracts/schemas/compositions-schema.yaml');

function makeValidator() {
  const raw = readFileSync(schemaPath, 'utf8');
  const schema = yaml.load(raw);
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv); // as core's validator does, so `format` is enforced here too
  return ajv.compile(schema);
}

/**
 * Validate, giving any composition that declares no endpoint one, so a test
 * about some other part of a composition is not failed by the required
 * endpoint. `validateAsWritten` checks a document exactly as given.
 */
function validate(doc) {
  const compositions = Object.fromEntries(Object.entries(doc.compositions ?? {}).map(([name, c]) =>
    [name, c && typeof c === 'object' && !('endpoint' in c) ? { ...c, endpoint: { path: `/test/${name}` } } : c]));
  return validateAsWritten(doc.compositions ? { ...doc, compositions } : doc);
}

function validateAsWritten(doc) {
  const { $schema, ...data } = doc;
  const validator = makeValidator();
  const valid = validator(data);
  return { valid, errors: validator.errors || [] };
}

function errorPaths(errors) {
  return errors.map(e => `${e.instancePath || '(root)'}: ${e.message}`);
}

// ---------------------------------------------------------------------------
// Structural requirements
// ---------------------------------------------------------------------------

test('compositions-schema structural requirements', async (t) => {

  const base = {
    version: '1.0',
    domain: 'intake',
    compositions: {
      members: {
        resource: 'ApplicationMember',
        bind: 'applicationId',
      },
    },
  };

  await t.test('accepts minimal valid document', () => {
    const { valid, errors } = validate(base);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('needs no version: $schema names what the document follows', () => {
    const { version: _, ...doc } = base;
    const { valid } = validate(doc);
    assert.equal(valid, true);
  });

  await t.test('domain is optional', () => {
    const { domain: _, ...doc } = base;
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('rejects unknown top-level keys', () => {
    const doc = { ...base, unknownKey: 'value' };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('composition requires resource', () => {
    const doc = {
      ...base,
      compositions: {
        members: { bind: 'applicationId' },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

});

// ---------------------------------------------------------------------------
// Bind
// ---------------------------------------------------------------------------

test('compositions-schema bind variants', async (t) => {

  function withBind(bind) {
    return {
      version: '1.0',
      compositions: {
        items: { resource: 'SomeResource', bind },
      },
    };
  }

  await t.test('bind as single string', () => {
    const { valid, errors } = validate(withBind('applicationId'));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('bind as array of two strings (compound join)', () => {
    const { valid, errors } = validate(withBind(['memberId', 'programId']));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('bind array must have at least two items', () => {
    const { valid } = validate(withBind(['memberId']));
    assert.equal(valid, false);
  });

});

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

test('compositions-schema fields selection', async (t) => {

  function withFields(fields) {
    return {
      version: '1.0',
      compositions: {
        items: { resource: 'SomeResource', fields },
      },
    };
  }

  await t.test('fields as list of names', () => {
    const { valid, errors } = validate(withFields(['firstName', 'lastName']));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('fields with alias', () => {
    const { valid, errors } = validate(withFields(['applicationId as clientApplicationId']));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('fields with wildcard', () => {
    const { valid, errors } = validate(withFields(['*']));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('fields array must have at least one item', () => {
    const { valid } = validate(withFields([]));
    assert.equal(valid, false);
  });

});

// ---------------------------------------------------------------------------
// Include map and nested nodes
// ---------------------------------------------------------------------------

test('compositions-schema include map', async (t) => {

  await t.test('inline include node with resource and bind', () => {
    const doc = {
      version: '1.0',
      compositions: {
        application: {
          resource: 'Application',
          include: {
            members: { resource: 'ApplicationMember', bind: 'applicationId' },
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('include node with filter', () => {
    const doc = {
      version: '1.0',
      compositions: {
        application: {
          resource: 'Application',
          include: {
            verifications: {
              resource: 'Verification',
              bind: 'applicationId',
              filter: "item.category == 'identity'",
            },
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('include node requires resource', () => {
    const doc = {
      version: '1.0',
      compositions: {
        application: {
          resource: 'Application',
          include: {
            members: { bind: 'applicationId' },
          },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('deeply nested include', () => {
    const doc = {
      version: '1.0',
      compositions: {
        application: {
          resource: 'Application',
          include: {
            members: {
              resource: 'ApplicationMember',
              bind: 'applicationId',
              include: {
                income: { resource: 'Income', bind: 'memberId' },
              },
            },
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});


// ---------------------------------------------------------------------------
// Endpoint declaration
// ---------------------------------------------------------------------------

test('compositions-schema endpoint declaration', async (t) => {

  await t.test('endpoint with path only', () => {
    const doc = {
      version: '1.0',
      compositions: {
        members: {
          resource: 'ApplicationMember',
          endpoint: { path: '/applications/{applicationId}/members-summary' },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('endpoint with methods and parentLink', () => {
    const doc = {
      version: '1.0',
      compositions: {
        members: {
          resource: 'ApplicationMember',
          endpoint: {
            path: '/applications/{applicationId}/members-summary',
            methods: ['get'],
            parentLink: true,
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('every composition declares an endpoint', () => {
    const { valid, errors } = validateAsWritten({
      version: '1.0', domain: 'intake',
      compositions: { members: { resource: 'ApplicationMember' } },
    });
    assert.ok(!valid);
    assert.ok(errors.some((e) => e.params?.missingProperty === 'endpoint'), errorPaths(errors).join('; '));
  });

  await t.test('an endpoint path is one or more segments, with no trailing slash, and a URI template', () => {
    for (const path of ['applications/x', '/applications/{applicationId/review', '/', '/applications/', '//x']) {
      const { valid } = validate({ version: '1.0', domain: 'intake', compositions: { m: { resource: 'Application', endpoint: { path } } } });
      assert.ok(!valid, path);
    }
  });

  await t.test('endpoint requires path', () => {
    const doc = {
      version: '1.0',
      compositions: {
        members: {
          resource: 'ApplicationMember',
          endpoint: { methods: ['get'] },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('endpoint methods must be valid HTTP verbs', () => {
    const doc = {
      version: '1.0',
      compositions: {
        members: {
          resource: 'ApplicationMember',
          endpoint: { path: '/applications/{id}/members', methods: ['invalidVerb'] },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

});

// ---------------------------------------------------------------------------
// State resource
// ---------------------------------------------------------------------------

test('compositions-schema state resource', async (t) => {

  await t.test('state with inline schema name', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          state: {
            schema: { name: 'ReviewProgress', type: 'object', properties: { status: { type: 'string' } } },
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('state with methods and flatten', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          state: {
            schema: { name: 'ReviewProgress', type: 'object', properties: { status: { type: 'string' } } },
            methods: ['patch'],
            flatten: true,
          },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('state requires schema', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          state: { methods: ['put'] },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('state schema requires name', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          state: { schema: { type: 'object' } },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('state methods must be put or patch', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          state: {
            schema: { name: 'ReviewProgress', type: 'object' },
            methods: ['get'],
          },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

});

// ---------------------------------------------------------------------------
// sectionView composite type
// ---------------------------------------------------------------------------

test('compositions-schema sectionView', async (t) => {

  const reviewContext = {
    version: '1.0',
    compositions: {
      reviewContext: {
        compositeType: 'sectionView',
        resource: 'Application',
        sections: {
          identity: { resource: 'ApplicationMember', bind: 'applicationId' },
          household: { resource: 'ApplicationHousehold', bind: 'applicationId' },
        },
        endpoint: { path: '/applications/{applicationId}/review' },
      },
    },
  };

  await t.test('valid sectionView with sections and endpoint', () => {
    const { valid, errors } = validate(reviewContext);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('sectionView with panel include', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          sections: {
            identity: { resource: 'ApplicationMember', bind: 'applicationId' },
          },
          panel: {
            include: {
              verifications: {
                resource: 'Verification',
                bind: 'applicationId',
                filter: "item.category == section.name",
              },
            },
          },
          endpoint: { path: '/applications/{applicationId}/review' },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('section node with fields and state', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          sections: {
            identity: {
              resource: 'ApplicationMember',
              bind: 'applicationId',
              fields: ['name', 'dateOfBirth'],
              state: {
                schema: { name: 'ReviewProgress', type: 'object' },
              },
            },
          },
          endpoint: { path: '/applications/{applicationId}/review' },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('section node with missing: empty (singleton resource)', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          sections: {
            household: {
              resource: 'ApplicationHousehold',
              bind: 'applicationId',
              missing: 'empty',
            },
          },
          endpoint: { path: '/applications/{applicationId}/review' },
        },
      },
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('compositeType must be sectionView (rejects unknown)', () => {
    const doc = {
      version: '1.0',
      compositions: {
        reviewContext: {
          compositeType: 'unknownType',
          resource: 'Application',
          endpoint: { path: '/applications/{applicationId}/review' },
        },
      },
    };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

});


test('compositions-schema editable', async (t) => {
  const editable = (extra = {}, include = {}) => ({
    version: '1.0',
    compositions: {
      applicationDetails: {
        compositeType: 'editable',
        resource: 'Application',
        include: { members: { resource: 'ApplicationMember', bind: 'applicationId', ...include } },
        ...extra,
      },
    },
  });

  await t.test('an editable composition with includes is valid', () => {
    const { valid, errors } = validate(editable());
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('records come whole: fields is refused on the composition and its includes', () => {
    assert.ok(!validate(editable({ fields: ['id', 'status'] })).valid);
    assert.ok(!validate(editable({}, { fields: ['id', 'firstName'] })).valid);
  });

  await t.test('a view may still select fields', () => {
    const doc = editable({ fields: ['id'] }, { fields: ['firstName'] });
    doc.compositions.applicationDetails.compositeType = 'view';
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('filter and flatten are refused on an include', () => {
    assert.ok(!validate(editable({}, { filter: "item.status == 'active'" })).valid);
    assert.ok(!validate(editable({}, { flatten: true })).valid);
  });

  await t.test('includes do not nest', () => {
    assert.ok(!validate(editable({}, {
      include: { incomes: { resource: 'Income', bind: 'memberId' } },
    })).valid);
  });

  await t.test('filter, flatten, sections and panel are refused on the composition', () => {
    for (const extra of [{ filter: 'true' }, { flatten: true }, { sections: { s: { resource: 'X' } } }, { panel: { include: {} } }]) {
      assert.ok(!validate(editable(extra)).valid, JSON.stringify(extra));
    }
  });

  await t.test('a composition that is not editable may still filter its includes', () => {
    const doc = editable({}, { filter: 'true' });
    delete doc.compositions.applicationDetails.compositeType;
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('view may be written out, and is what no type means', () => {
    const doc = editable({}, { filter: 'true' });
    doc.compositions.applicationDetails.compositeType = 'view';
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('sections and panel belong to sectionView only', () => {
    for (const extra of [{ sections: { s: { resource: 'X' } } }, { panel: { include: {} } }]) {
      const doc = editable(extra);
      doc.compositions.applicationDetails.compositeType = 'view';
      assert.ok(!validate(doc).valid, JSON.stringify(extra));
    }
  });

  await t.test('state belongs to sectionView only', () => {
    const state = { schema: { name: 'ReviewProgress', type: 'object' } };
    for (const type of ['view', 'editable']) {
      const doc = editable({ state });
      doc.compositions.applicationDetails.compositeType = type;
      assert.ok(!validate(doc).valid, type);
    }
  });

  await t.test('an endpoint declares only get; patch comes from the type', () => {
    const doc = editable({ endpoint: { path: '/applications/{applicationId}/details', methods: ['get', 'patch'] } });
    assert.ok(!validateAsWritten(doc).valid);
  });
});
