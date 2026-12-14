/**
 * Give every event a state machine emits its full type.
 *
 * A state machine may name what it emits by event alone (`submitted`); the
 * built contracts carry every event's full type
 * (`intake.application.submitted`), as subscribers, the events log and the
 * documents generated from the machine name it. Event types are never
 * prefixed: which deployment sent an event is its CloudEvents `source`, from
 * the set's `events.source` (build/settings.js).
 */

import { expandEmits } from '../event-names.js';
import { load } from '../load.browser.js';

/**
 * @param {import('../../types.js').Doc[]} docs
 * @returns {{ docs: object[], warnings: string[], applied: string[] }}
 */
export function expandEmitTypes(docs) {
  const expanded = docs.map((doc) => {
    if (doc.type !== 'state-machine' || !Array.isArray(doc.content?.machines) || !doc.content.domain) return doc;
    const machines = doc.content.machines.map((m) => expandEmits(m, doc.content.domain));
    return machines.every((m, i) => m === doc.content.machines[i]) ? doc : load({ ...doc, content: { ...doc.content, machines } });
  });
  return { docs: expanded, warnings: [], applied: [] };
}
