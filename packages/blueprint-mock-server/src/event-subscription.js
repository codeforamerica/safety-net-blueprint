/**
 * Event subscription engine — evaluates event-triggered rule sets.
 *
 * Subscribes to the event bus and, when a domain event fires, finds all rule sets
 * whose `on:` field matches the event type. For each matching rule set, resolves
 * context bindings using the event envelope as "this", evaluates rule conditions,
 * and executes actions (createResource, triggerTransition, etc.).
 *
 * The event envelope is the evaluation "resource" — this.subject, this.type,
 * this.source, this.data, etc. Context bindings resolve related entities from
 * the envelope fields (e.g., from: subject looks up the subject entity by ID).
 */

import { deliverEvent } from './routing.js';
import { arrivedThrough, isApiOf } from './routed-events.js';
import { theSystem } from './auth-context.js';
import { busyWith, takeTurn } from './record-turns.js';
import { executeTransition, performerFor, makePathCalls, checkGuardClauses } from './state-machine-runner.js';
import { slaTypesOfDomain } from './sla-engine.js';
import { openTransaction } from './transaction.js';
import { applyStepsWithCalls, whenReady, caughtEntities } from './state-machine-engine.js';
import { executeProcedures, resolveContextLayers } from './handlers/procedure-runner.js';
import { emitEvent, emitEventEnvelope, authContext, sourceOf } from './emit-event.js';
import { storageName, collectionNamed, buildInlineRules, eventDomainOf } from './collection-utils.js';
import { referencesByTarget, targetKey } from './references.js';

/**
 * Test whether a CloudEvents type matches the `on:` field value.
 */
function eventTypeMatches(eventType, onValue) {
  if (!onValue || !eventType) return false;
  return eventType === onValue;
}

/**
 * The collection a machine's records are stored in, from the contracts' model:
 * its domain and its resource's collection path, named the way the mock names
 * it when it registers that resource's routes (`eligibility/determinations/decisions`).
 * Null when the model has no resource for the machine; then there is no
 * record to find, and none is guessed.
 *
 * @param {{ domain?: string, resource?: { path(part: string): string|null } | null }} smEntry
 * @returns {string|null}
 */
function collectionOf(smEntry) {
  const path = smEntry.resource?.paths?.collection;
  return path ? storageName(smEntry.domain, path) : null;
}

/**
 * Find the smEntry (domain + object + stateMachine + machine) for a domain/collection pair.
 * @param {Array} allStateMachines - from discoverStateMachines()
 * @param {string} domain - e.g. "intake"
 * @param {string} collection - Where its records are kept, e.g. "intake/applications"
 */
function findSmEntryForCollection(allStateMachines, domain, collection) {
  return allStateMachines.find(sm => {
    if (sm.domain !== domain) return false;
    return collectionOf(sm) === collection;
  }) || null;
}

/**
 * Run a pending action call (call: { POST: domain/collection/{id}/action }) on
 * a mock with no stepCalls, reading the path by convention. The path is fully
 * interpolated: domain/collection/uuid/action.
 *
 * @returns {Promise<{ status: number, code?: string, message: string }|null>} The failure, or null
 */
async function executePendingOperation({ path, body }, now, allStateMachines, allSlaTypes, caller, traceparent = null, causationid = null, { store, instance }) {
  const parts = path.split('/');
  if (parts.length < 4) {
    return { status: 500, message: `path "${path}" must have at least 4 segments` };
  }
  const operation = parts.pop();    // "open"
  const resourceId = parts.pop();   // UUID
  const domain = parts[0];
  const collection = collectionNamed(parts.join('/'), instance.resources);

  const smEntry = findSmEntryForCollection(allStateMachines, domain, collection);
  if (!smEntry) {
    return { status: 500, message: `no state machine for ${collection}` };
  }

  try {
    const result = await executeTransition({
      store,
      instance,
      resourceName: collection,
      resourceId,
      trigger: operation,
      callerId: caller?.id || 'system',
      callerRoles: caller?.roles || ['system'],
      stateMachine: smEntry.stateMachine,
      machine: smEntry.machine,
      slaTypes: slaTypesOfDomain(allSlaTypes, domain),
      requestBody: body || {},
      traceparent,
      causationid,
      now,
    });
    return result.success ? null : { status: result.status, code: result.code, message: result.error, details: result.details };
  } catch (e) {
    return { status: 500, message: `"${operation}" on ${collection}/${resourceId} failed: ${e.message}` };
  }
}

/**
 * Apply a pending array-append (call: { PATCH: domain/collection/{id}, body: { field: { $push: value } } })
 * on a mock with no stepCalls.
 *
 * @returns {{ status: number, message: string }|null} The failure, or null
 */
function executePendingAppend({ path, body }, { store, instance }) {
  const parts = path.split('/');
  const id = parts.pop();
  const collection = collectionNamed(parts.join('/'), instance.resources);

  const existing = store.findById(collection, id);
  if (!existing) {
    return { status: 404, message: `${collection}/${id} not found` };
  }

  const patch = {};
  for (const [field, val] of Object.entries(body || {})) {
    if (val && typeof val === 'object' && '$push' in val) {
      const currentArr = Array.isArray(existing[field]) ? existing[field] : [];
      patch[field] = [...currentArr, val['$push']];
    } else {
      patch[field] = val;
    }
  }

  store.update(collection, id, patch);
  return null;
}

/**
 * Run each of a function's calls for one key after the one before it settles,
 * and a call for a key with nothing running at once. The reactions to events
 * that share a partitionkey run in order this way; events with no key wait
 * for nothing.
 *
 * @param {Map<unknown, Promise<void>>} running - The mock's reactions still running, by key
 * @param {unknown} key
 * @param {() => unknown} run
 * @returns {unknown} What the call returns, or a promise that settles when it has
 */
export function inOrder(running, key, run) {
  if (key == null) return run();
  const before = running.get(key);
  const result = before ? before.then(run) : run();
  if (!result || typeof result.then !== 'function') return result;
  const settled = result.then(() => {}, () => {});
  running.set(key, settled);
  settled.then(() => { if (running.get(key) === settled) running.delete(key); });
  return settled;
}

/**
 * Whether an event is about a machine's own resource: its type ends
 * `{domain}.{resource}.{event}` with the machine's domain and its resource's
 * event name, which is how every event is named.
 *
 * @param {string} type
 * @param {string} domain - The machine's domain
 * @param {string|undefined} eventName - Its resource's name in events, from core's model
 * @returns {boolean}
 */
function aboutOwnResource(type, domain, eventName) {
  const parts = String(type ?? '').split('.');
  if (parts.length < 3 || !domain || !eventName) return false;
  const [eventDomain, resource] = parts.slice(-3);
  return eventDomain === domain && resource === eventName;
}

/**
 * Register event subscriptions for all state machines that declare `on:`
 * entries, on the mock's own bus. Call once, when the mock is assembled.
 *
 * @param {object[]} allStateMachines
 * @param {object[]} [allSlaTypes]
 * @param {object[]} [apiSpecs]
 * @param {object} instance - The mock reacting (instance.js)
 * @param {object|null} [stepCalls] - What a step's call means, read against
 *   the API (step-calls.js); without it, calls fall back to reading the path
 *   by convention, which cannot create a nested record
 * @param {{ receives: Array<{ domain: string, api: string|null, event: string, id: string, entry: object }> }} [routedEvents]
 *   The received events routing sends elsewhere (routing.js); read when an
 *   event fires, so it can be filled in after this registers.
 */
export function registerEventSubscriptions(allStateMachines, allSlaTypes = [], apiSpecs = [], instance, stepCalls = null, routedEvents = { receives: [] }) {
  const { store, reactions } = instance;
  // Replace rather than accumulate, for a mock rebuilt from an edited
  // contract set: otherwise the first set of handlers stays attached, and
  // every event is handled twice.
  if (reactions.dispatch) {
    instance.bus.off('domain-event', reactions.dispatch);
    reactions.dispatch = null;
  }
  reactions.running.clear();
  reactions.pending.clear();
  const deps = { store, instance, stepCalls };

  // Collect each machine's on: entries — the events it reacts to
  const machineEventSubs = [];
  for (const smEntry of allStateMachines) {
    const onEvents = smEntry.machine?.on;
    if (!Array.isArray(onEvents)) continue;
    for (const entry of onEvents) {
      // A transition alone is a reaction too: the record moves to its state.
      if (entry.type && (Array.isArray(entry.steps) || entry.transition?.to)) {
        machineEventSubs.push({ smEntry, entry });
      }
    }
  }

  if (machineEventSubs.length === 0) return;

  console.log(`\n✓ Registered ${machineEventSubs.length} machine onEvent subscription(s):`);
  for (const { smEntry, entry } of machineEventSubs) {
    console.log(`  - ${smEntry.domain}/${smEntry.machine.object} onEvent → on: ${entry.type}`);
  }

  // Which resource each event names, by its domain and event name
  // (`intake.application`), and which records name each resource.
  const resourceOfEvent = new Map();
  for (const api of apiSpecs) {
    const domain = eventDomainOf(api);
    for (const top of api.doc?.model?.resources ?? []) {
      for (const resource of [top, ...top.singletons]) {
        if (resource.name && resource.eventName) resourceOfEvent.set(`${domain}.${resource.eventName}`, targetKey(domain, resource.name));
      }
    }
  }
  const references = referencesByTarget(apiSpecs);

  /**
   * For a transition on an event about another resource, this machine's
   * records that name the event's subject through a declared relationship
   * (validation requires exactly one). Null when the event is about the
   * machine's own resource: then the record is the subject.
   */
  function relatedRecords(smEntry, event) {
    if (aboutOwnResource(event.type, smEntry.domain, smEntry.resource?.eventName)) return null;
    // The type ends in {domain}.{resource}.{event}, after any prefix.
    const [domain, resource] = String(event.type ?? '').split('.').slice(-3);
    const named = resourceOfEvent.get(`${domain}.${resource}`);
    const collection = collectionOf(smEntry);
    const via = (references.get(named) ?? []).filter((reference) => reference.collection === collection);
    if (via.length !== 1) return null;
    const [{ path }] = via;
    return store.findAll(collection, {}, { limit: null }).items
      .filter((record) => path.reduce((value, key) => value?.[key], record) === event.subject);
  }

  // Each subscription to an event's type handles it, in order with the
  // events before it that share its partitionkey (inOrder below). One whose
  // API's receive operation is routed doesn't run here: the event is
  // delivered to whoever answers it instead, once, however many of the API's
  // machines react to it.
  // Every reaction until it's done, waiting its turn or running, so
  // whenIdle (idle.js) can tell when there are none.
  const track = (result) => {
    if (!result || typeof result.then !== 'function') return;
    const done = result.then(() => {}, () => {});
    reactions.pending.add(done);
    done.then(() => reactions.pending.delete(done));
  };
  // State machine entries name their API document by path.
  const apiDocs = new Map(apiSpecs.map((spec) => [spec.doc?.path, spec.doc]));
  reactions.dispatch = (event) => {
    const routed = routedEvents.receives.filter((receive) => eventTypeMatches(event.type, receive.event));
    // One that came from a service isn't sent back to it.
    const from = arrivedThrough(instance, event);
    for (const receive of routed) if (receive.entry !== from) deliverEvent(event, receive);
    for (const { smEntry, entry } of machineEventSubs) {
      if (!eventTypeMatches(event.type, entry.type)) continue;
      if (routed.some((receive) => isApiOf(receive, smEntry, apiDocs))) continue;
      // A transition on an event about another resource applies to this
      // machine's records that name it, through their declared relationship.
      const related = entry.transition ? relatedRecords(smEntry, event) : null;
      if (related) {
        for (const record of related) track(inOrder(reactions.running, event.partitionkey, () => react(smEntry, entry, event, record)));
      } else {
        track(inOrder(reactions.running, event.partitionkey, () => react(smEntry, entry, event)));
      }
    }
  };

  // One subscription handling one event. What it returns settles when the
  // reaction, and every call it makes, is done.
  //
  // The reaction and the calls it makes to its own domain are one
  // transaction (transaction.js): when it fails, every record of the domain
  // they changed is put back, and none of their events is sent.
  function react(smEntry, entry, event, relatedRecord = null) {
    let transaction = null;
    let stepsDid = null;
    let failed = false;
    try {
      const now = new Date().toISOString();
      const caller = theSystem();

      // When transition: is present, the event targets an existing resource
      // (identified by event.subject). Look it up and enforce the from state guard.
      let resource = {};
      let targetCollection = null;
      let originalSnapshot = null;
      if (entry.transition) {
        targetCollection = collectionOf(smEntry);
        if (!targetCollection) {
          console.error(`Machine onEvent "${entry.type}": the contracts' model has no resource for ${smEntry.machine.object} — skipping`);
          return;
        }
        const found = relatedRecord ?? store.findById(targetCollection, event.subject);
        if (!found) {
          console.error(`Machine onEvent "${entry.type}": resource "${event.subject}" not found in ${targetCollection} — skipping`);
          return;
        }
        // An action or reaction already changing the record finishes first,
        // and this one then starts over, reading the record as it was left
        // (record-turns.js).
        const busy = busyWith(instance, targetCollection, found.id);
        if (busy) {
          return busy.then(() => {
            const again = relatedRecord ? store.findById(targetCollection, relatedRecord.id) : null;
            if (relatedRecord && !again) return undefined;
            return react(smEntry, entry, event, again);
          });
        }
        const from = entry.transition.from;
        if (from) {
          const fromArr = Array.isArray(from) ? from : [from];
          if (!fromArr.includes(found.status)) return;
        }
        resource = { ...found };
        originalSnapshot = { ...found };
      } else if (aboutOwnResource(event.type, smEntry.domain, smEntry.resource?.eventName)) {
        // No transition, but the event is about one of this machine's own
        // records — a decision's machine hearing that a decision was created
        // — so $object is that record, found by the event's subject as a
        // transition finds it. An event about another resource gives the
        // machine no record of its own, and no $object: it reads the record's
        // id from this.subject and what the event carries from this.data.
        // The payload is never taken for the record.
        const collection = collectionOf(smEntry);
        const found = collection && store.findById(collection, event.subject);
        if (found) resource = { ...found };
      }

      const baseContext = {
        caller,
        object: { ...resource },
        request: {},
        this: event,
        now,
        instance,
      };

      const entities = resolveContextLayers(
        [smEntry.stateMachine?.context, smEntry.machine?.context, entry.context],
        resource,
        baseContext,
        store
      );
      if (entities === null) {
        console.error(`Machine onEvent "${entry.type}": required context binding failed — skipping`);
        return;
      }
      // The schemas the steps' values go into, so a null one doesn't accept is
      // left out (step-calls.js, schemasFor).
      const context = { ...baseContext, entities, schemas: stepCalls?.schemasFor?.(smEntry.machine), instance, domain: smEntry.domain };

      // The reaction's guards are clauses, as an action's are: it runs when
      // any clause passes, and the event is ignored otherwise.
      if (entry.guards?.length) {
        const refused = checkGuardClauses({
          guardItems: entry.guards, stateMachine: smEntry.stateMachine ?? {}, machine: smEntry.machine,
          callerRoles: caller.roles, resource, context, label: `handle ${entry.type}`,
        });
        if (refused) return;
      }

      transaction = openTransaction({ store, instance, domain: smEntry.domain, cause: event.id });
      // A call to an operation is made where it stands, as the system, its
      // events caused by this one. One that fails ends the reaction as an
      // action's does: what the steps did is undone, its catch: runs
      // instead, and with none, nothing it did is saved.
      const perform = performerFor({
        callerId: caller.id, callerRoles: caller.roles, timestamp: now,
        traceparent: event.traceparent ?? null, causationid: event.id ?? null, store, instance, stepCalls,
      });
      const before = { ...resource };
      const restore = () => {
        for (const key of Object.keys(resource)) if (!(key in before)) delete resource[key];
        Object.assign(resource, before);
      };
      const unhandled = ({ step, outcome }) => {
        failed = true;
        restore();
        if (step.fail !== undefined) {
          console.error(`Machine onEvent "${entry.type}": failed with ${outcome.status}: ${outcome.body?.message ?? ''} — nothing saved`);
          return;
        }
        const named = typeof step.call === 'string' ? step.call : step.call.operationId;
        // The fields at fault, when the API named them: "invalid data" alone
        // leaves whoever reads the log to reproduce the call to find out.
        const why = (outcome.body?.details ?? []).map((d) => `${d.field}: ${d.message}`).join('; ');
        console.error(`Machine onEvent "${entry.type}": call ${named} failed with ${outcome.status}: ${outcome.body?.message ?? ''}${why ? ` (${why})` : ''} — nothing saved`);
      };

      stepsDid = openTransaction({ store, instance, domain: smEntry.domain, cause: event.id });
      const reaction = whenReady(applyStepsWithCalls(entry.steps ?? [], resource, context, store, perform), (applied) => {
        if (applied.failed?.step.catch) stepsDid.rollback();
        else stepsDid.commit();
        if (!applied.failed) return finish(applied, context, entry.transition?.to);
        const { step, outcome } = applied.failed;
        if (!step.catch) return unhandled(applied.failed);
        restore();
        const failureContext = {
          ...context,
          object: { ...before },
          entities: caughtEntities(step, outcome, context.entities),
        };
        return whenReady(applyStepsWithCalls(step.catch.do ?? [], resource, failureContext, store, perform), (handled) =>
          handled.failed ? unhandled(handled.failed) : finish(handled, failureContext, step.catch.to ?? entry.transition?.to));
      });
      if (reaction && typeof reaction.then === 'function') {
        // It waits on a call: the record is its own until it's done.
        if (entry.transition) reaction.finally(takeTurn(instance, targetCollection, resource.id)).catch(() => {});
        reaction.catch((e) => console.error(`Machine onEvent "${entry.type}" failed:`, e.message));
      }
      // Its calls by path run once the record is saved and let go, so an
      // action they call on it reads it as the reaction left it.
      const done = whenReady(reaction, (saved) => (typeof saved === 'function' ? saved() : undefined));
      const settle = () => (failed ? transaction.rollback() : transaction.commit());
      if (done && typeof done.then === 'function') {
        return done.then(settle, (e) => {
          stepsDid.rollback();
          transaction.rollback();
          console.error(`Machine onEvent "${entry.type}" failed:`, e.message);
        });
      }
      settle();
      return done;
      // What a reaction's steps left to do, once they have run. Saves the
      // record, and returns what's left after: its calls by path, then its
      // creates and events.
      function finish(applied, at, target) {
        const { pendingCreates, pendingOperations, pendingAppends, pendingProcedures, pendingEvents } = applied;

        // Apply state transition if present (mutations are persisted after procedures run)
        if (target) {
          resource.status = target;
        }

        // Handle events emitted directly by onEvent steps
        const domain = smEntry.domain;
        // The record transitioned: the subject, or one naming it.
        const recordId = relatedRecord?.id ?? event.subject;
        const subjectId = entry.transition ? recordId : null;
        const allPendingEvents = [...(pendingEvents || [])];

        // Procedure calls (call: steps in on: blocks) run before anything is
        // saved; one whose call failed with nothing to handle it saves nothing.
        const inlineRules = buildInlineRules(smEntry.stateMachine, smEntry.machine);
        const procedures = pendingProcedures.length > 0
          ? executeProcedures(pendingProcedures, resource, inlineRules, at, store, perform)
          : { pendingOperations: [], pendingEvents: [] };

        return whenReady(procedures, ({ pendingOperations: procOps, pendingEvents: procEvts, failed }) => {
          if (failed) return unhandled(failed);
          allPendingEvents.push(...(procEvts || []));

          // Persist all resource mutations (from direct steps and procedures) after everything runs
          let saved = null;
          if (entry.transition && targetCollection && originalSnapshot) {
            const diff = {};
            for (const [key, value] of Object.entries(resource)) {
              if (originalSnapshot[key] !== value && key !== 'id' && key !== 'createdAt') {
                diff[key] = value;
              }
            }
            if (Object.keys(diff).length > 0) {
              saved = store.update(targetCollection, recordId, diff);
            }
          }

          return async () => {
            // Calls that name a record — a nested create, an update, another
            // action — made as the system. One that fails fails the reaction:
            // the record is put back, and nothing else it would do is done.
            const calls = [
              ...pendingAppends.map(({ path, body }) => ({ method: 'PATCH', path, body })),
              ...[...pendingOperations, ...procOps].map(({ path, body }) => ({ method: 'POST', path, body })),
            ];
            const failure = stepCalls
              ? await makePathCalls(calls, { stepCalls, store, instance, now, traceparent: event.traceparent ?? null, causationid: event.id ?? null })
              : await withoutStepCalls(calls);
            if (failure) {
              failed = true;
              const why = (failure.details ?? []).map((d) => `${d.field}: ${d.message}`).join('; ');
              console.error(`Machine onEvent "${entry.type}": call ${failure.call.method} ${failure.call.path} failed with ${failure.status}: ${failure.message ?? ''}${why ? ` (${why})` : ''} — nothing saved`);
              return;
            }

            // Handle collection creates
            for (const { entity, domain: entDomain, eventObject, stubUrl, data } of pendingCreates) {
              try {
                const stored = store.create(entity, data);
                const created = stepCalls?.startClocksAt(`${entDomain}${stubUrl ?? ''}`, stored, now) ?? stored;
                // Named for the resource the API serves at that path, where the
                // route can be found; otherwise for the path's last segment.
                let object = eventObject;
                try {
                  const resolved = stepCalls?.resolve('POST', `${entDomain}${stubUrl ?? ''}`);
                  if (resolved?.resource?.eventName) object = resolved.resource.eventName;
                } catch { /* not a declared route: keep the path's name */ }
                emitEvent({
                  instance,
                  domain: entDomain || smEntry.domain,
                  object,
                  action: 'created',
                  resourceId: created.id,
                  data: { ...created },
                  callerId: 'system',
                  traceparent: event.traceparent,
                  causationid: event.id,
                  now,
                });
              } catch (e) {
                console.error(`onEvent create failed for ${entity}:`, e.message);
              }
            }

            for (const evt of allPendingEvents) {
              try {
                emitEventEnvelope({
                  type: evt.type,
                  source: sourceOf(instance, domain),
                  subject: evt.subject ?? subjectId,
                  data: evt.data || null,
                  traceparent: event.traceparent,
                  causationid: event.id,
                  time: now,
                  ...authContext('system'),
                }, instance);
              } catch (e) {
                console.error(`onEvent emit "${evt.type}" failed:`, e.message);
              }
            }
          };
        });
      }

      // A mock with no stepCalls reads a call's path by convention: an
      // action on a record, or an array append. The first that fails is the
      // reaction's failure, as through makePathCalls.
      async function withoutStepCalls(calls) {
        for (const call of calls) {
          const failure = call.method === 'PATCH'
            ? executePendingAppend(call, deps)
            : await executePendingOperation(call, now, allStateMachines, allSlaTypes, caller, event.traceparent, event.id, deps);
          if (failure) return { call, ...failure };
        }
        return null;
      }
    } catch (e) {
      stepsDid?.rollback();
      transaction?.rollback();
      console.error(`Machine onEvent "${entry.type}" failed:`, e.message);
    }
  }

  instance.bus.on('domain-event', reactions.dispatch);
}
