/**
 * A transaction over one domain's records, as a service that owns the domain
 * would make one: an action, or a reaction to an event, and every call it
 * makes to its own domain, happen together or not at all.
 *
 * Two parts, as a database with a transactional outbox has them:
 *
 * - **An undo log** (undo-log.js) of the writes to the domain's collections,
 *   and of its events as they're saved. A rollback puts back every record
 *   they changed, the action's own and the ones its calls changed.
 * - **A hold on its events** (event-bus.js), so nothing hears them until the
 *   transaction commits, and nothing ever does if it rolls back. Its events
 *   are the domain's events it caused: the one named `cause` — an action's
 *   first event — and every event of the domain whose `causationid` names
 *   one of them. An event anyone else sends meanwhile passes through.
 *
 * Another domain is another service, which a real one couldn't roll back: a
 * call to it is done once it succeeds, and its events go out. A contract that
 * has to undo it handles the failure with `catch:` and calls what undoes it.
 *
 * The undo log can't tell whose write it records, so a client's write to the
 * domain waits until no transaction on it is open (domainSettled), as a
 * database holds a write behind another transaction's lock. Otherwise a
 * reaction waiting on a call would record a caseworker's completing an
 * interview meanwhile, and rolling back would undo it.
 */

import { openUndoLog } from './undo-log.js';
import { EVENTS_COLLECTION, sourceOf } from './emit-event.js';

/**
 * Open a transaction over a domain's records and events.
 *
 * @param {{ store: object, instance: object, domain: string, cause: string }} options -
 *   `cause` is the id of the action's first event, or of the event a reaction
 *   reacts to
 * @returns {{ commit: () => void, rollback: () => void }}
 */
export function openTransaction({ store, instance, domain, cause }) {
  // As the domain's events are sent: from the set's events.source, when it has one.
  const source = sourceOf(instance, domain);
  const ours = new Set([cause]);
  // An event of the domain this caused, which then causes others in turn.
  const caused = (event) => {
    if (event?.source !== source || !(ours.has(event.id) || ours.has(event.causationid))) return false;
    ours.add(event.id);
    return true;
  };
  const undo = openUndoLog(store, {
    only: (collection, record) => (collection === EVENTS_COLLECTION ? caused(record) : collection.startsWith(`${domain}/`)),
  });
  const events = instance.bus.hold(caused);
  const close = holdDomain(instance, domain);
  // Closed once: a second commit or rollback does nothing.
  let open = true;
  return {
    commit() {
      if (!open) return;
      open = false;
      undo.commit();
      close();
      events.release();
    },
    rollback() {
      if (!open) return;
      open = false;
      undo.rollback();
      close();
      events.discard();
    },
  };
}

/** Count a transaction open on a domain; the function returned closes it. */
function holdDomain(instance, domain) {
  instance.transactions ??= new Map();
  const held = instance.transactions.get(domain) ?? { open: 0, waiting: [] };
  instance.transactions.set(domain, held);
  held.open += 1;
  return () => {
    held.open -= 1;
    if (held.open > 0) return;
    for (const resume of held.waiting.splice(0)) resume();
  };
}

/**
 * Wait until no transaction on the domain is open: at once when none is.
 * One that opens while this waits is waited for too.
 *
 * @param {object} instance
 * @param {string} domain
 * @returns {Promise<void>|undefined}
 */
export function domainSettled(instance, domain) {
  const held = instance.transactions?.get(domain);
  if (!held || held.open === 0) return undefined;
  return new Promise((resume) => held.waiting.push(resume))
    .then(() => domainSettled(instance, domain));
}
