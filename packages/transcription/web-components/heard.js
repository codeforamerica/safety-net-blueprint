/**
 * The lines a session is hearing, from its events: each line_updated gives a
 * line's text so far, under its key, and its line_finished the line as it's
 * kept (transcription-sessions-state-machine.yaml). A finished line is still
 * shown until it's an entry of the transcript: the entry's created event names
 * the line_finished as its cause (causationid), as the transcript's state
 * machine says, so a line never leaves the screen between the two.
 */

/**
 * The lines being heard after one of the session's line events.
 *
 * @param {Map<string, { text?: string, speaker?: string, finished?: string }>} heard - By key, oldest first
 * @param {{ id?: string, type: string, data?: { key?: string, text?: string, speaker?: string } }} event
 * @returns {Map<string, { text?: string, speaker?: string, finished?: string }>}
 *   `finished` is the line_finished event's id, once the line is
 */
export function heardAfter(heard, event) {
  const { key, text, speaker } = event.data ?? {};
  const next = new Map(heard);
  if (event.type.endsWith('.line_finished')) next.set(key, { text, speaker, finished: event.id });
  else if (event.type.endsWith('.line_updated') && !heard.get(key)?.finished) next.set(key, { text, speaker });
  return next;
}

/**
 * The lines being heard once a transcript entry is created: the line it
 * came from, the line_finished its created event names as its cause, is the
 * entry now.
 *
 * @param {Map<string, { finished?: string }>} heard
 * @param {string|undefined} causationid - The entry's created event's
 * @returns {Map<string, object>}
 */
export function heardAfterEntry(heard, causationid) {
  return new Map([...heard].filter(([, line]) => !causationid || line.finished !== causationid));
}

/** The newest line still being heard, not yet finished, or undefined. */
export const stillHeard = (heard) => [...heard.values()].filter((line) => !line.finished).at(-1);
