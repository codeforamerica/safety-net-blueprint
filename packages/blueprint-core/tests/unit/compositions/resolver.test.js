/**
 * Unit tests for the compositions resolver.
 * Tests discovery, bind validation, and overlay generation.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import yaml from 'js-yaml';
import {
  extractResourceSlug,
  collectSchemaProperties,
  buildResourceSchemaIndex,
  validateBindFields,
  validateFieldsArrays,
  validateResourceNames,
  validateEditableKeys,
  validateSortableConfig,
  validateFlattenAndLinks,
  buildItemGetIndex,
  buildPathToSchemaMap,
  generateCompositionOverlay,
  generateCompositionOverlays,
  generateSectionViewPanelEndpoints,
  generateStateSchemas,
} from '../../../src/compositions.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function createTempDir() {
  const dir = join(__dirname, `tmp-compositions-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function removeTempDir(dir) {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

function writeYaml(dir, filename, obj) {
  writeFileSync(join(dir, filename), yaml.dump(obj), 'utf8');
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const minimalComposition = {
  $schema: 'https://contracts.codeforamerica.org/core/schemas/compositions-schema.yaml',
  version: '1.0',
  domain: 'test',
  compositions: {
    memberSummary: {
      resource: 'ApplicationMember',
      bind: 'applicationId',
      endpoint: {
        path: '/applications/{applicationId}/member-summary'
      }
    }
  }
};

const sectionViewComposition = {
  $schema: 'https://contracts.codeforamerica.org/core/schemas/compositions-schema.yaml',
  version: '1.0',
  domain: 'intake',
  compositions: {
    reviewContext: {
      compositeType: 'sectionView',
      resource: 'Application',
      endpoint: {
        path: '/applications/{applicationId}/review',
        parentLink: true
      },
      sections: {
        income: {
          resource: 'MemberIncome',
          bind: 'applicationId'
        },
        household: {
          resource: 'HouseholdInfo',
          bind: 'applicationId',
          missing: 'empty'
        }
      },
      panel: {
        include: {
          notes: {
            resource: 'ApplicationNote',
            bind: 'applicationId'
          }
        }
      }
    }
  }
};

const sampleOpenApiSpec = {
  openapi: '3.1.0',
  info: { title: 'Test', version: '1.0.0', 'x-domain': 'test' },
  paths: {
    '/applications/{applicationId}/member-incomes/{id}': {
      parameters: [{ $ref: '#/components/parameters/ApplicationIdParam' }],
      get: {
        operationId: 'getMemberIncome',
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MemberIncome' }
              }
            }
          }
        }
      }
    },
    '/applications/{applicationId}/household-info': {
      parameters: [{ $ref: '#/components/parameters/ApplicationIdParam' }],
      get: {
        operationId: 'getHouseholdInfo',
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HouseholdInfo' }
              }
            }
          }
        }
      }
    },
    '/applications/{applicationId}/notes/{noteId}': {
      get: {
        operationId: 'getNote',
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ApplicationNote' }
              }
            }
          }
        }
      }
    }
  },
  components: {
    parameters: {
      ApplicationIdParam: {
        name: 'applicationId',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' }
      }
    },
    schemas: {
      MemberIncome: {
        allOf: [
          { $ref: './schemas/common/income.yaml' },
          {
            type: 'object',
            properties: {
              id: { type: 'string' },
              applicationId: { type: 'string' },
              memberId: { type: 'string' },
              amount: { type: 'number' }
            }
          }
        ]
      },
      HouseholdInfo: {
        type: 'object',
        properties: {
          applicationId: { type: 'string' },
          householdSize: { type: 'integer' }
        }
      },
      ApplicationNote: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          applicationId: { type: 'string' },
          text: { type: 'string' }
        }
      }
    }
  }
};

// ---------------------------------------------------------------------------
// extractResourceSlug
// ---------------------------------------------------------------------------

describe('extractResourceSlug', () => {
  test('returns last non-param segment', () => {
    assert.equal(extractResourceSlug('/applications/{id}/member-incomes/{memberId}'), 'member-incomes');
  });

  test('handles top-level resource paths', () => {
    assert.equal(extractResourceSlug('/applications/{id}'), 'applications');
  });

  test('handles singleton paths without trailing param', () => {
    assert.equal(extractResourceSlug('/applications/{id}/household-info'), 'household-info');
  });

  test('returns null for param-only path', () => {
    assert.equal(extractResourceSlug('/{id}'), null);
  });
});

// ---------------------------------------------------------------------------
// collectSchemaProperties
// ---------------------------------------------------------------------------

describe('collectSchemaProperties', () => {
  test('collects flat properties', () => {
    const schema = {
      type: 'object',
      properties: { id: {}, name: {}, createdAt: {} }
    };
    const props = collectSchemaProperties(schema);
    assert.ok(props.has('id'));
    assert.ok(props.has('name'));
    assert.ok(props.has('createdAt'));
  });

  test('collects properties from allOf inline objects', () => {
    const schema = {
      allOf: [
        { $ref: './external.yaml' },
        { type: 'object', properties: { applicationId: {}, amount: {} } }
      ]
    };
    const props = collectSchemaProperties(schema);
    assert.ok(props.has('applicationId'));
    assert.ok(props.has('amount'));
  });

  test('skips $ref-only allOf members', () => {
    const schema = {
      allOf: [
        { $ref: './external.yaml' }
      ]
    };
    const props = collectSchemaProperties(schema);
    assert.equal(props.size, 0);
  });

  test('handles null/undefined gracefully', () => {
    assert.equal(collectSchemaProperties(null).size, 0);
    assert.equal(collectSchemaProperties(undefined).size, 0);
  });

  test('merges properties from both flat and allOf', () => {
    const schema = {
      properties: { id: {} },
      allOf: [
        { type: 'object', properties: { applicationId: {} } }
      ]
    };
    const props = collectSchemaProperties(schema);
    assert.ok(props.has('id'));
    assert.ok(props.has('applicationId'));
  });
});

// ---------------------------------------------------------------------------
// buildResourceSchemaIndex
// ---------------------------------------------------------------------------

describe('buildResourceSchemaIndex', () => {
  test('builds index from OpenAPI spec', () => {
    const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: sampleOpenApiSpec }];
    const index = buildResourceSchemaIndex(yamlFiles);

    assert.ok(index.has('test', 'MemberIncome'));
    assert.ok(index.get('test', 'MemberIncome').has('applicationId'));
    assert.ok(index.get('test', 'MemberIncome').has('memberId'));
    assert.ok(index.get('test', 'MemberIncome').has('amount'));
  });

  test('indexes HouseholdInfo (singleton path)', () => {
    const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: sampleOpenApiSpec }];
    const index = buildResourceSchemaIndex(yamlFiles);

    assert.ok(index.has('test', 'HouseholdInfo'));
    assert.ok(index.get('test', 'HouseholdInfo').has('applicationId'));
    assert.ok(index.get('test', 'HouseholdInfo').has('householdSize'));
  });

  test('indexes ApplicationNote', () => {
    const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: sampleOpenApiSpec }];
    const index = buildResourceSchemaIndex(yamlFiles);

    assert.ok(index.has('test', 'ApplicationNote'));
    assert.ok(index.get('test', 'ApplicationNote').has('applicationId'));
  });

  test('returns empty map for files without paths', () => {
    const yamlFiles = [{ relativePath: 'no-paths.yaml', spec: { openapi: '3.1.0' } }];
    const index = buildResourceSchemaIndex(yamlFiles);
    assert.deepEqual(index.names(null), []);
  });

  test('ignores paths without GET operation', () => {
    const spec = {
      paths: {
        '/things/{id}': {
          post: { operationId: 'createThing', responses: {} }
        }
      },
      components: { schemas: {} }
    };
    const index = buildResourceSchemaIndex([{ relativePath: 'test.yaml', spec }]);
    assert.deepEqual(index.names(null), []);
  });

  test('ignores GET operations without a local schema ref', () => {
    const spec = {
      paths: {
        '/things/{id}': {
          get: {
            responses: {
              '200': {
                content: {
                  'application/json': {
                    schema: { $ref: './external.yaml#/Thing' }
                  }
                }
              }
            }
          }
        }
      },
      components: { schemas: {} }
    };
    const index = buildResourceSchemaIndex([{ relativePath: 'test.yaml', spec }]);
    assert.deepEqual(index.names(null), []);
  });
});

// ---------------------------------------------------------------------------
// validateBindFields
// ---------------------------------------------------------------------------

describe('validateBindFields', () => {
  const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: sampleOpenApiSpec }];

  test('returns no errors when all bind fields are valid', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            sections: {
              income: { resource: 'MemberIncome', bind: 'applicationId' }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 0);
  });

  test('returns an error for an invalid bind field', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            sections: {
              income: { resource: 'MemberIncome', bind: 'nonExistentField' }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('nonExistentField'));
    assert.ok(errors[0].message.includes('MemberIncome'));
  });

  test('validates bind fields in include nodes', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            resource: 'Application',
            include: {
              notes: { resource: 'ApplicationNote', bind: 'badField' }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('badField'));
    assert.ok(errors[0].path.includes('/include/notes'));
  });

  test('validates bind fields in panel.include nodes', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            panel: {
              include: {
                notes: { resource: 'ApplicationNote', bind: 'badField' }
              }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].path.includes('/panel/include/notes'));
  });

  test('skips nodes whose resource is not in the index', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            sections: {
              x: { resource: 'UnknownResource', bind: 'anyField' }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 0, 'should not error for resources not in the index');
  });

  test('supports compound bind arrays', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            sections: {
              x: { resource: 'MemberIncome', bind: ['applicationId', 'badCompoundField'] }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('badCompoundField'));
  });

  test('reports error path correctly for nested compositions', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          reviewContext: {
            sections: {
              income: { resource: 'MemberIncome', bind: 'badField' }
            }
          }
        }
      }
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateBindFields(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].path.includes('/compositions/reviewContext/sections/income'));
  });
});

// ---------------------------------------------------------------------------
// validateFieldsArrays
// ---------------------------------------------------------------------------

describe('validateFieldsArrays', () => {
  const sampleSpec = {
    info: { 'x-domain': 'test' },
    paths: { '/applications/{id}': { get: { responses: { '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } } } } } },
    components: { schemas: { Application: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' }, programsAppliedFor: { type: 'array' } } } } },
  };
  const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: sampleSpec }];

  test('returns no errors when all fields exist on resource', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          review: { resource: 'Application', fields: ['id', 'status', 'programsAppliedFor'] },
        },
      },
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateFieldsArrays(compositionDoc, index);
    assert.equal(errors.length, 0);
  });

  test('errors when a field in fields: does not exist on resource', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          review: { resource: 'Application', fields: ['id', 'nonExistentField'] },
        },
      },
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateFieldsArrays(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('nonExistentField'));
  });

  test('an aliased field is checked by its source, not its alias', () => {
    const doc = (fields) => ({ domain: 'test', doc: { compositions: { review: { resource: 'Application', fields } } } });
    const index = buildResourceSchemaIndex(yamlFiles);
    assert.equal(validateFieldsArrays(doc(['status as applicationStatus']), index).length, 0);
    const errors = validateFieldsArrays(doc(['missing as present']), index);
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /field "missing" not found/);
  });

  test('skips nodes whose resource is not in the index', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          review: { resource: 'UnknownResource', fields: ['anything'] },
        },
      },
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateFieldsArrays(compositionDoc, index);
    assert.equal(errors.length, 0);
  });

  test('validates fields in include nodes', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          review: {
            resource: 'Application',
            fields: ['id'],
            include: {
              members: { resource: 'Application', fields: ['id', 'badField'] },
            },
          },
        },
      },
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    const errors = validateFieldsArrays(compositionDoc, index);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('badField'));
  });

  test('returns no errors for nodes without a fields: array', () => {
    const compositionDoc = {
      domain: 'test',
      doc: {
        compositions: {
          review: { resource: 'Application', bind: 'id' },
        },
      },
    };
    const index = buildResourceSchemaIndex(yamlFiles);
    assert.equal(validateFieldsArrays(compositionDoc, index).length, 0);
  });
});

// ---------------------------------------------------------------------------
// Scenario tests — simulate overlay changes; assert validator catches stale refs
// ---------------------------------------------------------------------------

describe('scenario: field rename in fields: array — overlay renames programsAppliedFor → programs', () => {
  // Built spec after the rename: Application no longer has programsAppliedFor
  const renamedSpec = {
    info: { 'x-domain': 'intake' },
    paths: {
      '/applications/{id}': {
        get: { responses: { '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } } } },
      },
    },
    components: {
      schemas: {
        Application: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            status: { type: 'string' },
            programs: { type: 'array' },
          },
        },
      },
    },
  };
  const index = buildResourceSchemaIndex([{ relativePath: 'intake-openapi.yaml', spec: renamedSpec }]);

  test('catches stale fields: [programsAppliedFor] (old field name)', () => {
    const compositionDoc = {
      domain: 'intake',
      doc: {
        compositions: {
          review: { resource: 'Application', fields: ['id', 'programsAppliedFor'] },
        },
      },
    };
    const errors = validateFieldsArrays(compositionDoc, index);
    assert.ok(errors.length > 0 && errors[0].message.includes('programsAppliedFor'),
      `Expected error for stale field name but got: ${JSON.stringify(errors)}`);
  });

  test('passes with fields: [programs] (updated field name)', () => {
    const compositionDoc = {
      domain: 'intake',
      doc: {
        compositions: {
          review: { resource: 'Application', fields: ['id', 'programs'] },
        },
      },
    };
    assert.equal(validateFieldsArrays(compositionDoc, index).length, 0);
  });
});

describe('scenario: field rename in bind: map — overlay renames programsAppliedFor → programs', () => {
  // Same built spec — field renamed in bind: key too
  const renamedSpec = {
    info: { 'x-domain': 'intake' },
    paths: {
      '/applications/{id}': {
        get: { responses: { '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } } } },
      },
    },
    components: {
      schemas: {
        Application: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            programs: { type: 'array' },
          },
        },
      },
    },
  };
  const index = buildResourceSchemaIndex([{ relativePath: 'intake-openapi.yaml', spec: renamedSpec }]);

  test('catches stale bind: programsAppliedFor (old field name)', () => {
    const compositionDoc = {
      domain: 'intake',
      doc: {
        compositions: {
          review: { resource: 'Application', bind: 'programsAppliedFor' },
        },
      },
    };
    const errors = validateBindFields(compositionDoc, index);
    assert.ok(errors.length > 0 && errors[0].message.includes('programsAppliedFor'),
      `Expected error for stale bind field but got: ${JSON.stringify(errors)}`);
  });

  test('passes with bind: programs (updated field name)', () => {
    const compositionDoc = {
      domain: 'intake',
      doc: {
        compositions: {
          review: { resource: 'Application', bind: 'programs' },
        },
      },
    };
    assert.equal(validateBindFields(compositionDoc, index).length, 0);
  });
});

// ---------------------------------------------------------------------------
// validateSortableConfig
// ---------------------------------------------------------------------------

describe('validateSortableConfig', () => {
  function makeDoc(sectionOverrides) {
    return {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            sections: {
              income: { resource: 'MemberIncome', bind: 'applicationId', ...sectionOverrides },
            },
          },
        },
      },
    };
  }

  test('returns no errors when sortable is absent', () => {
    const errors = validateSortableConfig(makeDoc({}));
    assert.equal(errors.length, 0);
  });

  test('returns no errors for valid field names', () => {
    const errors = validateSortableConfig(makeDoc({ sortable: { fields: ['amount', 'type', 'nested.field'] } }));
    assert.equal(errors.length, 0);
  });

  test('returns error for field name containing invalid characters', () => {
    const errors = validateSortableConfig(makeDoc({ sortable: { fields: ['amount', 'bad field!'] } }));
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('bad field!'));
    assert.ok(errors[0].path.includes('/income/sortable'));
  });

  test('returns error for invalid tieBreaker', () => {
    const errors = validateSortableConfig(makeDoc({ sortable: { fields: ['amount'], tieBreaker: 'bad-name' } }));
    assert.equal(errors.length, 1);
    assert.ok(errors[0].message.includes('bad-name'));
  });

  test('null tieBreaker is valid (disables tie-breaking)', () => {
    const errors = validateSortableConfig(makeDoc({ sortable: { fields: ['amount'], tieBreaker: null } }));
    assert.equal(errors.length, 0);
  });
});

// ---------------------------------------------------------------------------
// generateCompositionOverlay
// ---------------------------------------------------------------------------

describe('generateCompositionOverlay', () => {
  function makeParamIndex() {
    return new Map([
      ['applicationId', '#/components/parameters/ApplicationIdParam']
    ]);
  }

  test('returns null when no compositions have endpoints', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          noEndpoint: { resource: 'Thing', bind: 'parentId' }
        }
      }
    };
    const result = generateCompositionOverlay(compositionFile, makeParamIndex());
    assert.equal(result, null);
  });

  test('generates path and schema entries for a composition with an endpoint', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          memberSummary: {
            resource: 'ApplicationMember',
            bind: 'applicationId',
            endpoint: {
              path: '/applications/{applicationId}/member-summary'
            }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());

    assert.ok(overlay);
    assert.equal(overlay.overlay, '1.0.0');

    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    assert.ok(pathsAction);
    const pathEntry = pathsAction.update['/applications/{applicationId}/member-summary'];
    assert.ok(pathEntry);
    assert.ok(pathEntry.get);
    assert.equal(pathEntry.get.operationId, 'getMemberSummary');

    // Parameter should be resolved to $ref
    assert.deepEqual(pathEntry.parameters, [
      { $ref: '#/components/parameters/ApplicationIdParam' }
    ]);
  });

  test('falls back to inline param when ref not found', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          ctx: {
            resource: 'Thing',
            endpoint: { path: '/domains/{domainId}/ctx' }
          }
        }
      }
    };
    const emptyParamIndex = new Map();
    const overlay = generateCompositionOverlay(compositionFile, emptyParamIndex);

    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    const pathEntry = pathsAction.update['/domains/{domainId}/ctx'];
    assert.deepEqual(pathEntry.parameters, [
      { name: 'domainId', in: 'path', required: true, schema: { type: 'string' } }
    ]);
  });

  test('generates a stub response schema', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          memberSummary: {
            resource: 'ApplicationMember',
            endpoint: { path: '/applications/{applicationId}/member-summary' }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const schemasAction = overlay.actions.find(a => a.target === '$.components.schemas');
    assert.ok(schemasAction);
    assert.ok(schemasAction.update.MemberSummaryResponse);
  });

  test('targets the correct domain OpenAPI file', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          ctx: {
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/ctx' }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    assert.equal(overlay.extends, 'intake-openapi.yaml');
  });

  test('handles no path params', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          global: {
            resource: 'Thing',
            endpoint: { path: '/global-summary' }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, new Map());
    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    const pathEntry = pathsAction.update['/global-summary'];
    assert.equal(pathEntry.parameters, undefined);
  });
});

// ---------------------------------------------------------------------------
// generateCompositionOverlays (integration)
// ---------------------------------------------------------------------------

/**
 * What the caller hands `generateCompositionOverlays`: one entry per
 * compositions document. `discover`/`load` produce this in the pipeline; built
 * directly here so these test overlay generation rather than a directory walk.
 */
function compositionFilesFor(doc) {
  return [{ filePath: `${doc.domain}-compositions.yaml`, domain: doc.domain, doc }];
}

describe('generateCompositionOverlays', () => {
  test('generates one overlay per composition file with endpoints', () => {
    const yamlFiles = [{ relativePath: 'intake-openapi.yaml', spec: sampleOpenApiSpec }];
    const overlays = generateCompositionOverlays(compositionFilesFor(sectionViewComposition), yamlFiles);

    assert.equal(overlays.length, 1);
    assert.equal(overlays[0].domain, 'intake');
  });

  const reviewParameters = (yamlFiles) => {
    const [file] = compositionFilesFor(sectionViewComposition);
    const [{ overlay }] = generateCompositionOverlays([{ ...file, apiSpecFile: 'intake-openapi.yaml' }], yamlFiles);
    return overlay.actions.find(a => a.target === '$.paths').update['/applications/{applicationId}/review'].parameters;
  };

  test('uses parameter refs from the document the overlay patches', () => {
    const parameters = reviewParameters([{ relativePath: 'intake-openapi.yaml', spec: sampleOpenApiSpec }]);
    assert.deepEqual(parameters, [{ $ref: '#/components/parameters/ApplicationIdParam' }]);
  });

  test('never refers to a parameter only another document defines', () => {
    const elsewhere = {
      openapi: '3.1.0',
      components: { parameters: { AppParam: { name: 'applicationId', in: 'path', required: true, schema: { type: 'string' } } } },
    };
    const { components, ...withoutParameters } = sampleOpenApiSpec;
    const intake = { ...withoutParameters, components: { ...components, parameters: {} } };
    const parameters = reviewParameters([
      { relativePath: 'case-management-openapi.yaml', spec: elsewhere },
      { relativePath: 'intake-openapi.yaml', spec: intake },
    ]);
    assert.deepEqual(parameters, [{ name: 'applicationId', in: 'path', required: true, schema: { type: 'string' } }]);
  });

  test('skips composition files with no endpoint declarations', () => {
    const overlays = generateCompositionOverlays(compositionFilesFor({
      version: '1.0',
      domain: 'test',
      compositions: {
        ctx: { resource: 'Thing', bind: 'parentId' }
      }
    }), []);
    assert.equal(overlays.length, 0);
  });
});

// ---------------------------------------------------------------------------
// generateSectionViewPanelEndpoints
// ---------------------------------------------------------------------------

describe('generateSectionViewPanelEndpoints', () => {
  function makeParamIndex() {
    return new Map([
      ['applicationId', '#/components/parameters/ApplicationIdParam']
    ]);
  }

  const sections = {
    income: { resource: 'MemberIncome', bind: 'applicationId' },
    contact: { resource: 'Contact', bind: 'applicationId' },
  };

  test('returns one path per section (static paths, no {section} param)', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    const paths = Object.keys(result.paths);
    assert.equal(paths.length, 2);
    assert.ok(result.paths['/applications/{applicationId}/review/income'], 'income path present');
    assert.ok(result.paths['/applications/{applicationId}/review/contact'], 'contact path present');
    assert.ok(!paths.some(p => p.includes('{section}')), 'no {section} param in any path');
  });

  test('each path entry has parent path params (no section path param)', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    for (const pathEntry of Object.values(result.paths)) {
      assert.ok(pathEntry.parameters.some(p => p.$ref === '#/components/parameters/ApplicationIdParam'), 'has parent param ref');
      assert.ok(!pathEntry.parameters.some(p => p.name === 'section'), 'no section path param');
    }
  });

  test('each GET operation has standard query params (SearchQueryParam, LimitParam, OffsetParam, SortParam)', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    for (const pathEntry of Object.values(result.paths)) {
      const params = pathEntry.get.parameters;
      assert.ok(params.some(p => p.$ref === './components/parameters.yaml#/SearchQueryParam'), 'has SearchQueryParam');
      assert.ok(params.some(p => p.$ref === './components/parameters.yaml#/LimitParam'), 'has LimitParam');
      assert.ok(params.some(p => p.$ref === './components/parameters.yaml#/OffsetParam'), 'has OffsetParam');
      assert.ok(params.some(p => p.$ref === './components/parameters.yaml#/SortParam'), 'has SortParam');
    }
  });

  test('operationId follows get{Composition}{Section}Section pattern', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    assert.equal(result.paths['/applications/{applicationId}/review/income'].get.operationId, 'getReviewContextIncomeSection');
    assert.equal(result.paths['/applications/{applicationId}/review/contact'].get.operationId, 'getReviewContextContactSection');
  });

  test('schema name is {CompositionName}SectionResponse (shared across sections)', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    assert.equal(result.schemaName, 'ReviewContextSectionResponse');
  });

  test('section with sortable config gets x-sortable on its GET operation', () => {
    const sectionsWithSortable = {
      income: {
        resource: 'MemberIncome',
        bind: 'applicationId',
        sortable: { fields: ['amount', 'type'], default: 'amount', tieBreaker: 'id' },
      },
      contact: { resource: 'Contact', bind: 'applicationId' },
    };
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sectionsWithSortable, makeParamIndex());
    const incomeGet = result.paths['/applications/{applicationId}/review/income'].get;
    assert.ok(incomeGet['x-sortable'], 'income section has x-sortable');
    assert.deepEqual(incomeGet['x-sortable'].fields, ['amount', 'type']);
    assert.equal(incomeGet['x-sortable'].default, 'amount');
    assert.equal(incomeGet['x-sortable'].tieBreaker, 'id');

    const contactGet = result.paths['/applications/{applicationId}/review/contact'].get;
    assert.equal(contactGet['x-sortable'], undefined, 'contact section has no x-sortable');
  });

  test('sortable config without default or tieBreaker omits those fields', () => {
    const sectionsWithMinimalSortable = {
      income: {
        resource: 'MemberIncome',
        bind: 'applicationId',
        sortable: { fields: ['amount'] },
      },
    };
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sectionsWithMinimalSortable, makeParamIndex());
    const xSortable = result.paths['/applications/{applicationId}/review/income'].get['x-sortable'];
    assert.ok(xSortable);
    assert.deepEqual(xSortable.fields, ['amount']);
    assert.equal(xSortable.default, undefined);
    assert.equal(xSortable.tieBreaker, undefined);
  });

  test('falls back to inline param when parent path param not in index', () => {
    const result = generateSectionViewPanelEndpoints('myCtx', '/domains/{domainId}/ctx', { info: {} }, new Map());
    const pathEntry = result.paths['/domains/{domainId}/ctx/info'];
    assert.ok(pathEntry, 'path exists');
    const domainParam = pathEntry.parameters.find(p => p.name === 'domainId');
    assert.ok(domainParam, 'inline param for unknown parent param');
    assert.equal(domainParam.in, 'path');
  });

  test('GET 404 response uses shared ref', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', sections, makeParamIndex());
    for (const pathEntry of Object.values(result.paths)) {
      assert.equal(pathEntry.get.responses['404'].$ref, './components/responses.yaml#/NotFound');
    }
  });

  test('returns empty paths object when sections is empty', () => {
    const result = generateSectionViewPanelEndpoints('reviewContext', '/applications/{applicationId}/review', {}, makeParamIndex());
    assert.deepEqual(result.paths, {});
  });
});

// ---------------------------------------------------------------------------
// generateCompositionOverlay — sectionView panel endpoint
// ---------------------------------------------------------------------------

describe('generateCompositionOverlay — sectionView panel', () => {
  function makeParamIndex() {
    return new Map([['applicationId', '#/components/parameters/ApplicationIdParam']]);
  }

  test('sectionView emits one static path per section in addition to index path', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: {
              income: { resource: 'MemberIncome', bind: 'applicationId' },
              contact: { resource: 'Contact', bind: 'applicationId' },
            }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    assert.ok(pathsAction.update['/applications/{applicationId}/review'], 'index path present');
    assert.ok(pathsAction.update['/applications/{applicationId}/review/income'], 'income panel path present');
    assert.ok(pathsAction.update['/applications/{applicationId}/review/contact'], 'contact panel path present');
    assert.ok(!Object.keys(pathsAction.update).some(p => p.includes('{section}')), 'no {section} param in any path');
  });

  test('the index of sections takes the search and pagination parameters; a composition over one record does not', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: { income: { resource: 'MemberIncome', bind: 'applicationId' } },
          },
          memberSummary: {
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/member-summary' },
          },
        },
      },
    };
    const { update } = generateCompositionOverlay(compositionFile, makeParamIndex()).actions.find(a => a.target === '$.paths');
    assert.deepEqual(update['/applications/{applicationId}/review'].get.parameters.map(p => p.$ref), [
      './components/parameters.yaml#/SearchQueryParam',
      './components/parameters.yaml#/LimitParam',
      './components/parameters.yaml#/OffsetParam',
    ]);
    assert.equal(update['/applications/{applicationId}/member-summary'].get.parameters, undefined);
  });

  test('non-sectionView composition does not emit panel paths', () => {
    const compositionFile = {
      domain: 'test',
      doc: {
        compositions: {
          memberSummary: {
            resource: 'ApplicationMember',
            endpoint: { path: '/applications/{applicationId}/member-summary' }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    const paths = Object.keys(pathsAction.update);
    assert.equal(paths.length, 1, 'only index path for non-sectionView');
    assert.ok(!paths.some(p => p.includes('{section}')), 'no panel path for non-sectionView');
  });

  test('sectionView emits panel schema alongside index schema', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: { income: { resource: 'MemberIncome', bind: 'applicationId' } }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const schemasAction = overlay.actions.find(a => a.target === '$.components.schemas');
    assert.ok(schemasAction.update.ReviewContextResponse, 'index schema present');
    assert.ok(schemasAction.update.ReviewContextSectionResponse, 'panel schema present');
  });

  test('sectionView emits section enum schema in the overlay', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: { demographics: {}, identity: {}, income: {} }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const schemasAction = overlay.actions.find(a => a.target === '$.components.schemas');
    const enumSchema = schemasAction.update.ReviewContextSections;
    assert.ok(enumSchema, 'section enum schema present');
    assert.deepEqual(enumSchema.enum, ['demographics', 'identity', 'income']);
    assert.equal(enumSchema['x-generated'], 'section-enum');
  });

  test('a state resource\'s section parameter takes its values from the section enum', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: { demographics: {}, income: {} },
            state: { resource: 'ReviewProgress', bind: 'applicationId', schema: { name: 'ReviewProgress', properties: {} } },
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const pathsAction = overlay.actions.find(a => a.target === '$.paths');
    const sectionParams = Object.entries(pathsAction.update)
      .filter(([path]) => path.includes('/{section}'))
      .flatMap(([, item]) => item.parameters ?? [])
      .filter((param) => param.name === 'section');
    assert.ok(sectionParams.length > 0, 'state paths take a section');
    for (const param of sectionParams) {
      assert.deepEqual(param.schema, { $ref: '#/components/schemas/ReviewContextSections' });
    }
  });

  test('sectionView with no sections does not emit section enum', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          reviewContext: {
            compositeType: 'sectionView',
            resource: 'Application',
            endpoint: { path: '/applications/{applicationId}/review' },
            sections: {}
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const schemasAction = overlay.actions.find(a => a.target === '$.components.schemas');
    assert.ok(!schemasAction.update.ReviewContextSections, 'no enum schema for empty sections');
  });

  test('non-sectionView composition does not emit section enum', () => {
    const compositionFile = {
      domain: 'intake',
      doc: {
        compositions: {
          memberSummary: {
            resource: 'ApplicationMember',
            endpoint: { path: '/applications/{applicationId}/member-summary' }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(compositionFile, makeParamIndex());
    const schemasAction = overlay.actions.find(a => a.target === '$.components.schemas');
    const keys = Object.keys(schemasAction.update);
    assert.ok(!keys.some(k => k.endsWith('Sections')), 'no enum schema for non-sectionView');
  });
});

// Real-file smoke tests are in blueprint-cli/tests/compositions-resolver-integration.test.js

// ---------------------------------------------------------------------------
// buildPathToSchemaMap
// ---------------------------------------------------------------------------

describe('buildPathToSchemaMap', () => {
  const specWithPaths = {
    paths: {
      '/applications/{applicationId}': {
        get: {
          responses: {
            '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } }
          }
        }
      },
      '/applications': {
        get: {
          responses: {
            '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/ApplicationListResponse' } } } }
          }
        }
      }
    },
    components: {
      schemas: {
        Application: {
          allOf: [
            { $ref: '#/components/schemas/ApplicationWritable' },
            { type: 'object', properties: { id: { type: 'string' } } }
          ]
        },
        ApplicationListResponse: {
          type: 'object',
          properties: { items: { type: 'array' } }
        }
      }
    }
  };

  test('maps path to schema name', () => {
    const map = buildPathToSchemaMap([{ relativePath: 'intake-openapi.yaml', spec: specWithPaths }]);
    assert.ok(map.has('/applications/{applicationId}'));
    assert.equal(map.get('/applications/{applicationId}').schemaName, 'Application');
  });

  test('detects hasAllOf correctly', () => {
    const map = buildPathToSchemaMap([{ relativePath: 'intake-openapi.yaml', spec: specWithPaths }]);
    assert.equal(map.get('/applications/{applicationId}').hasAllOf, true);
    assert.equal(map.get('/applications').hasAllOf, false);
  });

  test('skips paths with no GET response schema $ref', () => {
    const spec = {
      paths: {
        '/things/{id}': { get: { responses: { '200': { content: { 'application/json': { schema: { type: 'object' } } } } } } }
      },
      components: { schemas: {} }
    };
    const map = buildPathToSchemaMap([{ relativePath: 'test.yaml', spec }]);
    assert.equal(map.size, 0);
  });

  test('returns empty map for specs with no paths', () => {
    const map = buildPathToSchemaMap([{ relativePath: 'empty.yaml', spec: {} }]);
    assert.equal(map.size, 0);
  });
});

// ---------------------------------------------------------------------------
// parentLink overlay injection
// ---------------------------------------------------------------------------

describe('parentLink overlay injection', () => {
  const specWithApplication = {
    paths: {
      '/applications/{applicationId}': {
        get: {
          responses: {
            '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Application' } } } }
          }
        }
      }
    },
    components: {
      schemas: {
        Application: {
          allOf: [
            { $ref: '#/components/schemas/ApplicationWritable' },
            { type: 'object', properties: { id: { type: 'string' } } }
          ]
        }
      }
    }
  };

  const parentSchemaMap = buildPathToSchemaMap([{ relativePath: 'intake-openapi.yaml', spec: specWithApplication }]);

  const compositionFile = {
    domain: 'intake',
    filePath: '/tmp/intake-compositions.yaml',
    doc: {
      compositions: {
        reviewContext: {
          compositeType: 'sectionView',
          resource: 'Application',
          endpoint: {
            path: '/applications/{applicationId}/review',
            parentLink: true,
          },
          sections: { demographics: { resource: 'ApplicationMember', bind: 'applicationId' } },
        }
      }
    }
  };

  test('emits an update action adding to Application.allOf', () => {
    const overlay = generateCompositionOverlay(compositionFile, new Map(), parentSchemaMap);
    assert.ok(overlay, 'overlay should be generated');
    const updateAction = overlay.actions.find(a =>
      a.target === '$.components.schemas.Application.allOf' && a.update
    );
    assert.ok(updateAction, 'should have update action for Application.allOf');
    assert.equal(overlay.extends, 'intake-openapi.yaml');
    assert.ok(updateAction.update.properties._links, '_links property should be present');
    assert.ok(
      updateAction.update.properties._links.properties.reviewContext,
      '_links.reviewContext should be present'
    );
  });

  test('emits update action on properties for non-allOf parent schemas', () => {
    const plainSpec = {
      paths: {
        '/things/{thingId}': {
          get: {
            responses: {
              '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Thing' } } } }
            }
          }
        }
      },
      components: {
        schemas: {
          Thing: { type: 'object', properties: { id: { type: 'string' } } }
        }
      }
    };
    const plainParentSchemaMap = buildPathToSchemaMap([{ relativePath: 'test-openapi.yaml', spec: plainSpec }]);
    const plainCompositionFile = {
      domain: 'test',
      filePath: '/tmp/test-compositions.yaml',
      doc: {
        compositions: {
          thingView: {
            resource: 'Thing',
            endpoint: {
              path: '/things/{thingId}/view',
              parentLink: true,
            }
          }
        }
      }
    };
    const overlay = generateCompositionOverlay(plainCompositionFile, new Map(), plainParentSchemaMap);
    const updateAction = overlay.actions.find(a =>
      a.target === '$.components.schemas.Thing.properties' && a.update
    );
    assert.ok(updateAction, 'should have update action for Thing.properties');
    assert.ok(updateAction.update._links, '_links should be in update');
  });

  test('emits no extra actions when parentSchemaMap is not provided', () => {
    const overlay = generateCompositionOverlay(compositionFile, new Map());
    const appendActions = overlay.actions.filter(a => a.append);
    assert.equal(appendActions.length, 0, 'no append actions without parentSchemaMap');
  });

  test('emits no extra actions when parent path not found in map', () => {
    const emptyMap = new Map();
    const overlay = generateCompositionOverlay(compositionFile, new Map(), emptyMap);
    const appendActions = overlay.actions.filter(a => a.append);
    assert.equal(appendActions.length, 0, 'no append actions when parent not in map');
  });
});

// ---------------------------------------------------------------------------
// generateStateSchemas
// ---------------------------------------------------------------------------

describe('generateStateSchemas', () => {
  test('returns empty object when stateConfig is null', () => {
    assert.deepEqual(generateStateSchemas(null), {});
  });

  test('returns empty object when stateConfig has no schema.name', () => {
    assert.deepEqual(generateStateSchemas({ schema: { properties: { foo: { type: 'string' } } } }), {});
  });

  test('generates three schemas from state config with name', () => {
    const state = { schema: { name: 'ReviewProgress' } };
    const schemas = generateStateSchemas(state);
    assert.ok('ReviewProgressWritable' in schemas, 'Writable schema present');
    assert.ok('ReviewProgress' in schemas, 'resource schema present');
    assert.ok('ReviewProgressListResponse' in schemas, 'ListResponse schema present');
  });

  test('writable schema includes user-defined properties', () => {
    const state = {
      schema: {
        name: 'ReviewProgress',
        properties: {
          status: { type: 'string', enum: ['not_started', 'complete'] },
          notes: { type: 'string' },
        },
      },
    };
    const schemas = generateStateSchemas(state);
    const writable = schemas.ReviewProgressWritable;
    assert.ok(writable.properties?.status, 'status property present');
    assert.ok(writable.properties?.notes, 'notes property present');
  });

  test('writable schema omits properties key when schema has no properties', () => {
    const state = { schema: { name: 'ReviewProgress' } };
    const schemas = generateStateSchemas(state);
    assert.ok(!schemas.ReviewProgressWritable.properties, 'no properties key when none defined');
  });

  test('writable schema includes required when declared', () => {
    const state = {
      schema: {
        name: 'ReviewProgress',
        properties: { status: { type: 'string' } },
        required: ['status'],
      },
    };
    const schemas = generateStateSchemas(state);
    assert.deepEqual(schemas.ReviewProgressWritable.required, ['status']);
  });

  test('resource schema uses allOf referencing writable schema', () => {
    const state = { schema: { name: 'ReviewProgress' } };
    const schemas = generateStateSchemas(state);
    const resource = schemas.ReviewProgress;
    assert.ok(Array.isArray(resource.allOf), 'resource schema uses allOf');
    const ref = resource.allOf.find(e => e.$ref);
    assert.equal(ref?.$ref, '#/components/schemas/ReviewProgressWritable');
  });

  test('list response schema references the resource schema', () => {
    const state = { schema: { name: 'ReviewProgress' } };
    const schemas = generateStateSchemas(state);
    const list = schemas.ReviewProgressListResponse;
    assert.equal(list.properties.items.items.$ref, '#/components/schemas/ReviewProgress');
  });
});

// ---------------------------------------------------------------------------
// Overlay-then-generate: explicit overlay on composition YAML flows through
// ---------------------------------------------------------------------------

describe('overlay-then-generate: explicit overlay on composition YAML flows into generated OpenAPI', () => {
  const baseCompositionDoc = {
    version: '1.0',
    domain: 'test',
    compositions: {
      appReview: {
        compositeType: 'sectionView',
        resource: 'Application',
        endpoint: { path: '/applications/{applicationId}/review' },
        sections: {},
        state: {
          resource: 'ApplicationReviewProgress',
          bind: 'applicationId',
          schema: {
            name: 'ReviewProgress',
            properties: {
              status: { type: 'string', enum: ['not_started', 'complete'] },
            },
          },
        },
      },
    },
  };

  // Simulate what build.js does: refresh composition doc from currentResults
  // (which contains the post-overlay version of the composition YAML file).
  function applyExplicitOverlayToDoc(doc) {
    // An overlay that adds a field to state.schema.properties
    const overlaidDoc = JSON.parse(JSON.stringify(doc));
    overlaidDoc.compositions.appReview.state.schema.properties.notes = { type: 'string' };
    return overlaidDoc;
  }

  test('property added via explicit overlay appears in generated {Name}Writable', () => {
    const overlaidDoc = applyExplicitOverlayToDoc(baseCompositionDoc);
    const compositionFiles = [{ domain: 'test', filePath: 'test-compositions.yaml', doc: overlaidDoc }];
    const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: { paths: {}, components: { schemas: {} } } }];

    const overlays = generateCompositionOverlays(compositionFiles, yamlFiles);
    const testOverlay = overlays.find(o => o.domain === 'test');
    assert.ok(testOverlay, 'overlay generated for test domain');

    const schemasAction = testOverlay.overlay.actions.find(a => a.target === '$.components.schemas');
    assert.ok(schemasAction, 'schemas action present');

    const writableSchema = schemasAction.update?.ReviewProgressWritable;
    assert.ok(writableSchema, 'ReviewProgressWritable in generated overlay');
    assert.ok(writableSchema.properties?.notes, 'notes (from overlay) in ReviewProgressWritable');
    assert.ok(writableSchema.properties?.status, 'baseline status still present');
  });

  test('without overlay, only baseline properties appear in generated {Name}Writable', () => {
    const compositionFiles = [{ domain: 'test', filePath: 'test-compositions.yaml', doc: baseCompositionDoc }];
    const yamlFiles = [{ relativePath: 'test-openapi.yaml', spec: { paths: {}, components: { schemas: {} } } }];

    const overlays = generateCompositionOverlays(compositionFiles, yamlFiles);
    const schemasAction = overlays.find(o => o.domain === 'test')?.overlay.actions.find(a => a.target === '$.components.schemas');
    const writableSchema = schemasAction?.update?.ReviewProgressWritable;

    assert.ok(writableSchema?.properties?.status, 'baseline status present');
    assert.ok(!writableSchema?.properties?.notes, 'notes not present without overlay');
  });
});

// ---------------------------------------------------------------------------
// Resource names
// ---------------------------------------------------------------------------

describe('validateResourceNames', () => {
  const index = buildResourceSchemaIndex([{ relativePath: 'test-openapi.yaml', spec: sampleOpenApiSpec }]);
  const doc = (resource) => ({
    domain: 'test',
    doc: { compositions: { review: { resource: 'HouseholdInfo', include: { incomes: { resource, bind: 'applicationId' } } } } },
  });

  test('a resource named by its schema is found', () => {
    assert.deepEqual(validateResourceNames(doc('MemberIncome'), index), []);
  });

  test('a path segment or storage name is reported, not skipped', () => {
    for (const name of ['member-incomes', 'application-member-incomes']) {
      const errors = validateResourceNames(doc(name), index);
      assert.equal(errors.length, 1, name);
      assert.match(errors[0].message, /names no resource/);
      assert.ok(errors[0].path.endsWith('/include/incomes'));
    }
  });
});

describe('resources by domain', () => {
  // A schema name is unique only within a domain, so a composition finds its
  // resource in its own domain, even when another has one of the same name.
  const notes = (domain, property) => ({
    relativePath: `${domain}-openapi.yaml`,
    spec: {
      info: { 'x-domain': domain },
      paths: { '/notes/{id}': { get: { responses: { '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Note' } } } } } } } },
      components: { schemas: { Note: { type: 'object', properties: { id: { type: 'string' }, [property]: { type: 'string' } } } } },
    },
  });
  const index = buildResourceSchemaIndex([notes('a', 'text'), notes('b', 'body')]);
  const doc = (domain, field) => ({ domain, doc: { compositions: { review: { resource: 'Note', fields: [field] } } } });

  test("each domain's composition is checked against its own resource", () => {
    assert.deepEqual(validateFieldsArrays(doc('a', 'text'), index), []);
    assert.deepEqual(validateFieldsArrays(doc('b', 'body'), index), []);
    assert.equal(validateFieldsArrays(doc('b', 'text'), index).length, 1);
  });

  test('a resource only another domain has is reported', () => {
    const [error] = validateResourceNames(doc('c', 'text'), index);
    assert.match(error.message, /names no resource in domain "c"/);
  });
});

describe('buildResourceSchemaIndex and expanded foreign keys', () => {
  test("binds by the stored key an expand-style x-relationship replaced", () => {
    const spec = {
      info: { 'x-domain': 'test' },
      paths: { '/members/{id}': { get: { responses: { '200': { content: { 'application/json': { schema: { $ref: '#/components/schemas/Member' } } } } } } } },
      components: { schemas: { Member: { type: 'object', properties: {
        id: { type: 'string' },
        application: { type: 'object', 'x-relationship': { type: 'fk', resource: 'Application', style: 'expand' } },
      } } } },
    };
    const props = buildResourceSchemaIndex([{ relativePath: 'test.yaml', spec }]).get('test', 'Member');
    assert.ok(props.has('application'));
    assert.ok(props.has('applicationId'));
  });
});

// ---------------------------------------------------------------------------
// Editable compositions
// ---------------------------------------------------------------------------

describe('editable composition generation', () => {
  const ok = (name) => ({ '200': { content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } });
  const spec = {
    info: { 'x-domain': 'intake' },
    paths: {
      '/applications/{applicationId}': { get: { responses: ok('Application') } },
      '/applications/{applicationId}/members': { get: { responses: ok('ApplicationMemberList') }, post: { responses: {} } },
      '/applications/{applicationId}/members/{memberId}': { get: { responses: ok('ApplicationMember') } },
      '/applications/{applicationId}/household-info': { get: { responses: ok('HouseholdInfo') }, patch: { responses: ok('HouseholdInfo') } },
    },
    components: { schemas: { Application: { type: 'object' }, ApplicationMember: { type: 'object' }, HouseholdInfo: { type: 'object' } } },
  };
  const yamlFiles = [{ relativePath: 'domains/intake/intake-openapi.yaml', spec }];
  const compositions = {
    applicationDetails: {
      compositeType: 'editable',
      resource: 'Application',
      include: {
        members: { resource: 'ApplicationMember', bind: 'applicationId' },
        household: { resource: 'HouseholdInfo', bind: 'applicationId' },
      },
      endpoint: { path: '/applications/{applicationId}/details' },
    },
    applicationSummary: { resource: 'Application', endpoint: { path: '/applications/{applicationId}/summary' } },
  };
  const [{ overlay }] = generateCompositionOverlays(
    [{ domain: 'intake', doc: { compositions }, apiSpecFile: 'domains/intake/intake-openapi.yaml' }], yamlFiles);
  const paths = overlay.actions.find((a) => a.target === '$.paths').update;
  const schemas = overlay.actions.find((a) => a.target === '$.components.schemas').update;

  test('the root sits under its key, includes keyed by id, a singleton as one record or null', () => {
    const response = schemas.ApplicationDetailsResponse;
    assert.deepEqual(response.required, ['application', 'members', 'household']);
    assert.equal(response.additionalProperties, false);
    assert.deepEqual(response.properties.application, { $ref: '#/components/schemas/Application' });
    assert.deepEqual(response.properties.members.propertyNames, { format: 'uuid' });
    assert.deepEqual(response.properties.members.additionalProperties, { $ref: '#/components/schemas/ApplicationMember' });
    assert.deepEqual(response.properties.household.anyOf, [{ $ref: '#/components/schemas/HouseholdInfo' }, { type: 'null' }]);
  });

  test('it serves a PATCH taking a JSON Patch, with an Idempotency-Key', () => {
    const patch = paths['/applications/{applicationId}/details'].patch;
    assert.equal(patch.operationId, 'updateApplicationDetails');
    assert.deepEqual(Object.keys(patch.requestBody.content), ['application/json-patch+json']);
    assert.match(patch.requestBody.content['application/json-patch+json'].schema.$ref, /operations\.yaml#\/\$defs\/JsonPatch$/);
    assert.ok(patch.parameters.some((p) => p.$ref?.endsWith('#/IdempotencyKeyParam')));
    assert.deepEqual(Object.keys(patch.responses), ['200', '400', '403', '404', '409', '415', '422', '500']);
    assert.equal(patch['x-relationship'].type, 'composition');
  });

  test('a view keeps its GET only', () => {
    assert.equal(paths['/applications/{applicationId}/summary'].patch, undefined);
    assert.ok(paths['/applications/{applicationId}/summary'].get);
  });

  test('a record declared in another document is referenced relatively', () => {
    const other = { relativePath: 'domains/intake/members-openapi.yaml', spec: {
      info: { 'x-domain': 'intake' },
      paths: { '/people/{personId}': { get: { responses: ok('Person') } } },
      components: { schemas: { Person: { type: 'object' } } },
    } };
    const withPerson = { applicationDetails: { ...compositions.applicationDetails, include: { people: { resource: 'Person', bind: 'applicationId' } } } };
    const [{ overlay: o }] = generateCompositionOverlays(
      [{ domain: 'intake', doc: { compositions: withPerson }, apiSpecFile: 'domains/intake/intake-openapi.yaml' }], [...yamlFiles, other]);
    const response = o.actions.find((a) => a.target === '$.components.schemas').update.ApplicationDetailsResponse;
    assert.deepEqual(response.properties.people.additionalProperties, { $ref: './members-openapi.yaml#/components/schemas/Person' });
  });

  test('an include under the root key is reported', () => {
    const doc = { domain: 'intake', doc: { compositions: { d: { ...compositions.applicationDetails, include: { application: { resource: 'ApplicationMember' } } } } } };
    const errors = validateEditableKeys(doc);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].path.endsWith('/include/application'));
  });
});

// ---------------------------------------------------------------------------
// flatten and links
// ---------------------------------------------------------------------------

describe('validateFlattenAndLinks', () => {
  const ok = (name) => ({ '200': { content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } });
  const yamlFiles = [{ relativePath: 'tickets-openapi.yaml', spec: {
    info: { 'x-domain': 'tickets' },
    paths: {
      '/tickets/{ticketId}': { get: { responses: ok('Ticket') } },
      '/tickets/{ticketId}/comments/{commentId}': { get: { responses: ok('Comment') } },
      '/tickets/{ticketId}/resolution': { get: { responses: ok('Resolution') } },
    },
    components: { schemas: {
      Ticket: { type: 'object', properties: { id: { type: 'string' } } },
      Comment: { type: 'object', properties: { id: { type: 'string' }, ticketId: { type: 'string' } } },
      Resolution: { type: 'object', properties: { ticketId: { type: 'string' } } },
    } },
  } }];
  const resources = buildResourceSchemaIndex(yamlFiles);
  const itemGets = buildItemGetIndex(yamlFiles);
  const check = (include) => validateFlattenAndLinks(
    { domain: 'tickets', doc: { compositions: { summary: { resource: 'Ticket', links: true, include } } } },
    resources, itemGets);

  test('flatten with a bind or a filter, and links on a resource with an item GET, are fine', () => {
    assert.deepEqual(check({
      latest: { resource: 'Comment', bind: 'ticketId', flatten: true },
      pinned: { resource: 'Comment', filter: "item.pinned == true", flatten: true },
      comments: { resource: 'Comment', bind: 'ticketId', links: true },
    }), []);
  });

  test('flatten with neither bind nor filter is reported', () => {
    const errors = check({ latest: { resource: 'Comment', flatten: true } });
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /bind or a filter/);
    assert.ok(errors[0].path.endsWith('/include/latest'));
  });

  test('flatten and links together are reported', () => {
    const errors = check({ latest: { resource: 'Comment', bind: 'ticketId', flatten: true, links: true } });
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /can't both be set/);
  });

  test('links on a resource with no GET by id is reported', () => {
    const errors = check({ resolution: { resource: 'Resolution', bind: 'ticketId', links: true } });
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /GET for each Resolution/);
    assert.ok(errors[0].path.endsWith('/include/resolution'));
  });
});

describe('validate reports flatten and links findings in a compositions document', async () => {
  const { toDoc } = await import('../../../src/doc.js');
  const { validate } = await import('../../../src/validate.js');
  const ok = (name) => ({ get: { responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: `#/components/schemas/${name}` } } } } } } });
  const api = toDoc({
    path: '/set/tickets-openapi.yaml',
    relativePath: 'tickets-openapi.yaml',
    type: 'openapi',
    content: {
      openapi: '3.1.0',
      info: { title: 'Tickets', version: '1.0.0', 'x-domain': 'tickets' },
      paths: { '/tickets/{ticketId}': ok('Ticket'), '/tickets/{ticketId}/comments/{commentId}': ok('Comment') },
      components: { schemas: {
        Ticket: { type: 'object', properties: { id: { type: 'string' } } },
        Comment: { type: 'object', properties: { id: { type: 'string' }, ticketId: { type: 'string' } } },
      } },
    },
  });
  const compositions = toDoc({
    path: '/set/tickets-compositions.yaml',
    relativePath: 'tickets-compositions.yaml',
    type: 'compositions',
    content: {
      domain: 'tickets',
      compositions: { summary: {
        resource: 'Ticket',
        include: { latest: { resource: 'Comment', flatten: true } },
        endpoint: { path: '/tickets/{ticketId}/summary' },
      } },
    },
  });

  test('a flattened include with neither bind nor filter', () => {
    const errors = validate([api, compositions]).results.flatMap((r) => r.errors);
    const found = errors.filter((e) => /bind or a filter/.test(e.message));
    assert.equal(found.length, 1, JSON.stringify(errors));
    assert.equal(found[0].path, '/set/tickets-compositions.yaml#/compositions/summary/include/latest');
  });
});
