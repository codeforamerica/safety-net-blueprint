/**
 * Unit tests for the state machine schema.
 * Validates structural correctness by running inline fixtures through the JSON Schema.
 * Smoke tests against real safety-net-contracts files live in blueprint-cli/tests/state-machine-schema.test.js.
 */

import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import Ajv2020 from 'ajv/dist/2020.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const contractsRoot = join(__dirname, '../../../');
const schemaPath = join(contractsRoot, 'base-contracts/schemas/state-machine-schema.yaml');

function loadSchema() {
  const raw = readFileSync(schemaPath, 'utf8');
  return yaml.load(raw);
}

function makeValidator() {
  const schema = loadSchema();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  // Preload referenced schemas so $ref paths resolve.
  const platformEventsPath = join(contractsRoot, 'base-contracts/defs/events.yaml');
  const platformEvents = yaml.load(readFileSync(platformEventsPath, 'utf8'));
  ajv.addSchema(platformEvents, 'base-contracts/defs/events.yaml');
  const commonEnumsPath = join(contractsRoot, 'base-contracts/defs/enums.yaml');
  const commonEnums = yaml.load(readFileSync(commonEnumsPath, 'utf8'));
  ajv.addSchema(commonEnums, 'base-contracts/defs/enums.yaml');
  const operationsPath = join(contractsRoot, 'base-contracts/defs/operations.yaml');
  ajv.addSchema(yaml.load(readFileSync(operationsPath, 'utf8')), 'base-contracts/defs/operations.yaml');
  return ajv.compile(schema);
}

function validate(doc) {
  const { $schema, ...data } = doc;
  const validate = makeValidator();
  const valid = validate(data);
  return { valid, errors: validate.errors || [] };
}

function errorPaths(errors) {
  return errors.map(e => `${e.instancePath || '(root)'}: ${e.message}`);
}

// ---------------------------------------------------------------------------
// Structural requirements
// ---------------------------------------------------------------------------

test('state-machine-schema structural requirements', async (t) => {

  const base = {
    version: '1.0',
    domain: 'test',
    apiSpec: 'test-openapi.yaml',
    machines: [
      {
        object: 'Widget',
        states: [{ id: 'active' }],
        initialState: 'active',
      },
    ],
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

  await t.test('domain is optional for a library file, which omits machines too', () => {
    // A platform file carries guards and procedures to be inherited via
    // extends. It declares no machines, and no domain — its identity is not
    // domain-scoped, and a contract set need not have any particular domain
    // for it to sit in.
    const { domain: _, machines: __, ...doc } = base;
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('domain is required once machines are declared', () => {
    // Without this, such a document is dropped by anything indexing by domain
    // and the only symptom is a transition endpoint that does not exist.
    const { domain: _, ...doc } = base;
    const { valid, errors } = validate(doc);
    assert.equal(valid, false, 'machines without a domain must not validate');
    assert.ok(
      errors.some((e) => /domain/.test(e.message ?? '')),
      `expected a domain error, got: ${errorPaths(errors).join(', ')}`
    );
  });

  await t.test('apiSpec is optional (platform files omit it)', () => {
    const { apiSpec: _, ...doc } = base;
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('machines is optional (platform files omit it)', () => {
    const { machines: _, ...doc } = base;
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('machines must have at least one entry', () => {
    const doc = { ...base, machines: [] };
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('a state needs only its id', () => {
    const doc = { ...base, machines: [{ ...base.machines[0], states: [{ id: 'active' }] }] };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('machine with no events or actions is valid', () => {
    const { valid, errors } = validate(base);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});

// ---------------------------------------------------------------------------
// Triggers
// ---------------------------------------------------------------------------

test('state-machine-schema trigger types', async (t) => {

  function withTriggers(triggers) {
    return {
      version: '1.0', domain: 'test', apiSpec: 'test-openapi.yaml',
      machines: [{
        object: 'Widget',
        states: [{ id: 'draft' }, { id: 'active' }],
        initialState: 'draft',
        triggers,
      }],
    };
  }

  function withEvents(events) {
    return {
      version: '1.0', domain: 'test', apiSpec: 'test-openapi.yaml',
      machines: [{
        object: 'Widget',
        states: [{ id: 'draft' }, { id: 'active' }],
        initialState: 'draft',
        on: events,
      }],
    };
  }

  await t.test('events list (replaces triggers.onEvent)', () => {
    const doc = withEvents([{
      type: 'domain.widget.created',
      steps: [{ call: 'assignToQueue', description: 'Route on create' }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('events list with name:', () => {
    const doc = withEvents([{
      type: 'external.domain.thing_happened',
      steps: [{ emit: { type: 'domain.test.reacted', description: 'React' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('events list with transition', () => {
    const doc = withEvents([{
      type: 'external.domain.thing_happened',
      transition: { from: 'draft', to: 'active' },
      steps: [{ emit: { type: 'domain.test.activated', description: 'Activate' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

test('state-machine-schema action types', async (t) => {

  function withActions(actions) {
    return {
      version: '1.0', domain: 'test', apiSpec: 'test-openapi.yaml',
      machines: [{
        object: 'Widget',
        states: [{ id: 'draft' }, { id: 'active' }],
        initialState: 'draft',
        actions,
      }],
    };
  }

  await t.test('action with full transition and guards', () => {
    const doc = withActions([{
      id: 'activate',
      guards: [{ actors: ['readwrite'], conditions: ['callerIsCaseworker'] }],
      transition: { from: 'draft', to: 'active' },
      steps: [
        { set: { field: 'activatedAt', value: '$now', description: 'Record activation time' } },
        { emit: { type: 'domain.test.activated', description: 'Emit event' } },
      ],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('action without transition (in-place)', () => {
    const doc = withActions([{
      id: 'flag',
      steps: [{ set: { field: 'flagged', value: true, description: 'Flag it' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('action with a transition and no steps', () => {
    const doc = withActions([{ id: 'activate', transition: { from: 'draft', to: 'active' } }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('action with neither a transition nor steps is rejected', () => {
    const doc = withActions([{ id: 'activate', description: 'Does nothing' }]);
    assert.equal(validate(doc).valid, false);
  });

  await t.test('action with multi-state from', () => {
    const doc = withActions([{
      id: 'withdraw',
      transition: { from: ['draft', 'active'], to: 'draft' },
      steps: [{ emit: { type: 'domain.test.withdrawn', description: 'Emit event' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('action with transition from only (no state change)', () => {
    const doc = withActions([{
      id: 'complete-review',
      transition: { from: 'active' },
      guards: [{ actors: ['readwrite'], conditions: ['callerIsCaseworker'] }],
      steps: [{ emit: { type: 'domain.test.review_completed', description: 'Signal review done' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('action with schema.request', () => {
    const doc = withActions([{
      id: 'withdraw',
      transition: { from: 'active', to: 'draft' },
      schema: {
        request: {
          type: 'object',
          required: ['reason'],
          properties: { reason: { type: 'string' } },
        },
      },
      steps: [{ emit: { type: 'domain.test.withdrawn', data: { reason: '$request.reason' }, description: 'Emit' } }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('operation with evaluate step', () => {
    const doc = withActions([{
      id: 'release',
      transition: { from: 'active', to: 'draft' },
      steps: [
        { set: { field: 'assignedToId', value: null, description: 'Clear assignment' } },
        { call: 'assignToQueue', description: 'Re-evaluate routing' },
      ],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('operation with call step (object form, create)', () => {
    const doc = withActions([{
      id: 'complete',
      transition: { from: 'active', to: 'draft' },
      steps: [{
        if: '$request.createFollowUp == true',
        then: [{
          call: { POST: 'workflow/tasks', body: { taskType: 'follow_up', status: 'pending' } },
        }],
        description: 'Create follow-up task',
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('operation with call step (object form, PATCH append)', () => {
    const doc = withActions([{
      id: 'add-note',
      transition: { from: 'active' },
      steps: [{
        call: { PATCH: 'widgets/{object.id}', body: { notes: { $push: '$request.note' } } },
        description: 'Append note',
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  // The method is the key. A step written as path: and method: used to pass
  // validation and then do nothing: the engine found no method key, skipped
  // the step and let the transition succeed (#463).
  const callStep = (call) => withActions([{ id: 'route', transition: { from: 'active' }, steps: [{ call }] }]);
  const callErrors = (errors) => errors.filter((e) => e.instancePath.endsWith('/call') || e.instancePath.includes('/call/'));

  // A call to an operation, by its operationId or held in data, made as the
  // caller, with what to do when it fails.
  const step = (fields) => withActions([{ id: 'accept', transition: { from: 'active', to: 'draft' }, steps: [fields] }]);

  await t.test('call step naming an operation by operationId, run as the caller, with catch', () => {
    const { valid, errors } = validate(step({
      call: {
        operationId: 'updateWidget',
        parameters: [{ name: 'widgetId', in: 'path', value: '$object.widgetId' }],
        requestBody: { payload: { color: '$request.color' } },
      },
      runAs: 'caller',
      catch: { as: 'refusal', to: 'active', do: [{ set: { field: 'lastError', value: '$refusal.message' } }] },
    }));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('call step taking its call from data', () => {
    const { valid, errors } = validate(step({ call: '$request.call', runAs: 'caller' }));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('runAs is system or caller', () => {
    const { valid } = validate(step({ call: '$request.call', runAs: 'admin' }));
    assert.ok(!valid, 'must not validate');
  });

  await t.test('catch takes only as, do and to', () => {
    const { valid } = validate(step({ call: '$request.call', catch: { retry: 3 } }));
    assert.ok(!valid, 'must not validate');
  });

  await t.test('a call naming an operation takes the OperationCall shape', () => {
    const { valid } = validate(step({ call: { operationId: 'updateWidget', params: [] } }));
    assert.ok(!valid, 'must not validate');
  });

  await t.test('call step with path: and method: instead of a method key is refused', () => {
    const { valid, errors } = validate(callStep({ path: 'eligibility/determinations', method: 'POST' }));
    assert.ok(!valid, 'must not validate');
    assert.ok(callErrors(errors).length > 0, errorPaths(errors).join('\n'));
  });

  await t.test('call step with two method keys is refused', () => {
    const { valid } = validate(callStep({ POST: 'a/things', PATCH: 'a/things/1' }));
    assert.ok(!valid);
  });

  await t.test('call step with a method key, body and description is accepted', () => {
    const { valid, errors } = validate(callStep({ DELETE: 'a/things/1', body: { reason: '$request.reason' }, description: 'Remove it' }));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('call step with bind: (string — whole response)', () => {
    const doc = withActions([{
      id: 'assess',
      steps: [{
        call: { POST: 'intake/assessments', body: { applicationId: '$object.id' } },
        bind: '$assessment',
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('call step with bind: (map — selected fields)', () => {
    const doc = withActions([{
      id: 'assess',
      steps: [{
        call: { POST: 'intake/assessments', body: { applicationId: '$object.id' } },
        bind: { eligible: '$eligible', reason: '$reason' },
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('evaluate step — string bind (whole result)', () => {
    const doc = withActions([{
      id: 'check-eligibility',
      steps: [{
        evaluate: 'workRequirements',
        inputs: {
          person: '$object.applicant',
          policy: '$policyConfig',
        },
        bind: '$evaluation',
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('evaluate step — map bind (selected outputs)', () => {
    const doc = withActions([{
      id: 'check-probes',
      steps: [{
        evaluate: 'snapInterviewProbes',
        inputs: { household: '$members' },
        bind: {
          incomeInconsistency: '$incomeInconsistency',
          abawdMembers: '$abawdMembers',
        },
      }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('evaluate step — inputs optional (no inputs)', () => {
    const doc = withActions([{
      id: 'check',
      steps: [{ evaluate: 'workRequirements', bind: '$result' }],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('evaluate step — requires evaluate key', () => {
    const doc = withActions([{
      id: 'check',
      // Missing evaluate: — no step type key matches
      steps: [{ inputs: { person: '$object.applicant' }, bind: '$result' }],
    }]);
    const { valid } = validate(doc);
    assert.equal(valid, false);
  });

  await t.test('evaluate step followed by if using bound result', () => {
    const doc = withActions([{
      id: 'check-and-act',
      steps: [
        {
          evaluate: 'workRequirements',
          inputs: { person: '$object.applicant' },
          bind: '$evaluation',
        },
        {
          if: '$evaluation.resolved.eligible == true',
          then: [{ emit: { type: 'domain.test.eligible', description: 'Eligible' } }],
        },
      ],
    }]);
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});

// ---------------------------------------------------------------------------
// Guards composition
// ---------------------------------------------------------------------------

test('state-machine-schema guards composition', async (t) => {

  function docWithGuards(conditions) {
    return {
      version: '1.0', domain: 'test', apiSpec: 'test-openapi.yaml',
      machines: [{
        object: 'Widget',
        states: [{ id: 'draft' }],
        initialState: 'draft',
        actions: [{
          id: 'do-thing',
          guards: [{ actors: ['readwrite'], conditions }],
          steps: [{ emit: { type: 'domain.test.done', description: 'Done' } }],
        }],
      }],
    };
  }

  await t.test('string condition (single guard id)', () => {
    const { valid, errors } = validate(docWithGuards(['callerIsCaseworker']));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('any: composition', () => {
    const { valid, errors } = validate(docWithGuards([{ any: ['callerIsCaseworker', 'callerIsSupervisor'] }]));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('all: composition', () => {
    const { valid, errors } = validate(docWithGuards([{ all: ['callerIsCaseworker', 'taskIsUnassigned'] }]));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('mixed string and any: in same conditions list', () => {
    const { valid, errors } = validate(docWithGuards(['taskIsUnassigned', { any: ['callerIsCaseworker', 'callerIsSupervisor'] }]));
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});

// ---------------------------------------------------------------------------
// Domain-level guards and rules
// ---------------------------------------------------------------------------

test('state-machine-schema domain-level guards and rules', async (t) => {

  const base = {
    version: '1.0', domain: 'test', apiSpec: 'test-openapi.yaml',
    machines: [{
      object: 'Widget',
      states: [{ id: 'active' }],
      initialState: 'active',
    }],
  };

  await t.test('guards array with CEL condition (null check)', () => {
    const doc = {
      ...base,
      guards: [{ id: 'widgetIsUnassigned', condition: 'object.assignedToId == null' }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('guards array with CEL condition (role check)', () => {
    const doc = {
      ...base,
      guards: [{ id: 'callerIsSupervisor', condition: '"supervisor" in caller.roles' }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with if step (conditional)', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'openApplication',
        context: [{ application: { from: 'intake/applications', where: { id: '$task.subjectId' } } }],
        steps: [{
          if: '$task.taskType == "application_review" && $application.status == "submitted"',
          then: [{ call: { POST: 'intake/applications/$application.id/open' } }],
        }],
        description: 'Open the application',
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with no condition (then only, call object form)', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'alwaysRunRule',
        steps: [{ call: { POST: 'intake/applications/$application.id/satisfy' } }],
        description: 'Always runs',
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with if/then/else step', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'routingRule',
        description: 'Route to appropriate queue',
        steps: [{
          if: '$application.programs.size() == 1 && "snap" in $application.programs',
          then: [{ set: { field: 'queueId', value: '$snapQueue.id' } }],
          else: [{ set: { field: 'queueId', value: '$generalQueue.id' } }],
        }],
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with match/when step', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'routeByCategory',
        description: 'Route by verification category',
        steps: [{
          match: '$object.category',
          when: {
            identity: [{ call: { POST: 'data-exchange/service-calls' } }],
            income: [
              { call: { POST: 'data-exchange/service-calls' } },
              { call: { POST: 'data-exchange/service-calls' } },
            ],
          },
        }],
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with if wrapping match step', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'updateOnResult',
        description: 'Handle result when verification is found',
        steps: [{
          if: '$verification.id != null',
          then: [{
            match: '$this.data.result',
            when: {
              conclusive: [{ call: { POST: 'intake/applications/verifications/$verification.id/satisfy' } }],
              inconclusive: [{ call: { POST: 'intake/applications/verifications/$verification.id/mark-inconclusive' } }],
            },
          }],
        }],
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('procedure with context bindings', () => {
    const doc = {
      ...base,
      procedures: [{
        id: 'openApplicationRule',
        description: 'Open the application',
        context: [
          { task: { from: 'workflow/tasks', where: { id: '$this.subject' } } },
          { application: { from: 'intake/applications', where: { id: '$task.subjectId' } } },
        ],
        steps: [{
          if: '$task.taskType == "application_review"',
          then: [{ call: { POST: 'intake/applications/$application.id/open' } }],
        }],
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('multiple machines in one file', () => {
    const doc = {
      ...base,
      machines: [
        ...base.machines,
        {
          object: 'WidgetDocument',
          states: [{ id: 'requested' }, { id: 'verified' }],
          initialState: 'requested',
          actions: [{
            id: 'verify',
            guards: [{ actors: ['system'], conditions: ['callerIsSystem'] }],
            transition: { from: 'requested', to: 'verified' },
            steps: [{ emit: { type: 'domain.test.verified', description: 'Mark verified' } }],
          }],
        },
      ],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

  await t.test('machine with both events and actions', () => {
    const doc = {
      ...base,
      machines: [{
        object: 'Widget',
        states: [{ id: 'draft' }, { id: 'active' }],
        initialState: 'draft',
        on: [{
          type: 'domain.widget.created',
          steps: [{ call: 'routing-rule', description: 'Route on create' }],
        }],
        actions: [{
          id: 'activate',
          guards: [{ actors: ['readwrite'], conditions: ['callerIsCaseworker'] }],
          transition: { from: 'draft', to: 'active' },
          steps: [{ emit: { type: 'domain.test.activated', description: 'Activate' } }],
        }],
      }],
    };
    const { valid, errors } = validate(doc);
    assert.ok(valid, errorPaths(errors).join('\n'));
  });

});
