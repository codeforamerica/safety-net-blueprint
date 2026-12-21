/**
 * What the set's annotations call things, as the generated client carries
 * them in `Annotations`, keyed as an annotation file keys them.
 */

/** An id in words, for one with no label: `in_person` → In person. */
export const inWords = (id) => {
  const words = String(id ?? '').replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * An element's label, or its id in words.
 *
 * @param {object} [client] - A context's generated client module
 * @param {string} section - Such as `operations`, `state-machine` or `registry`
 * @param {string} key - Such as `transcript.recording`
 * @param {string} id - What to put in words when there's no label
 * @returns {string}
 */
export const labelOf = (client, section, key, id) => client?.Annotations?.[section]?.[key]?.label ?? inWords(id);

/** An element's description, for the person using the app, or undefined. */
export const descriptionOf = (client, section, key) => client?.Annotations?.[section]?.[key]?.description;
