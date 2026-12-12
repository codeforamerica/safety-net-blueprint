/**
 * When the mock has nothing left to do.
 *
 * A request is answered as soon as its own change is made; the reactions to
 * the events it sent run after, and those can send events of their own. A
 * test that checks what they did has to wait until they're all done, rather
 * than a guessed time, which fails whenever the machine is busy, and can't
 * show that something didn't happen.
 */

import { domainSettled } from './transaction.js';

/**
 * Settle once no reaction is waiting or running, and no domain has a
 * transaction open: everything the requests so far set off is done.
 *
 * @param {object} instance - The mock (instance.js)
 * @returns {Promise<void>}
 */
export async function whenIdle(instance) {
  for (;;) {
    const busy = [
      ...(instance.reactions?.pending ?? []),
      ...[...(instance.transactions?.keys() ?? [])].map((domain) => domainSettled(instance, domain)).filter(Boolean),
    ];
    if (busy.length === 0) return;
    await Promise.all(busy);
  }
}
