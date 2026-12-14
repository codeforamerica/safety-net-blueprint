/**
 * Where a finding is: the document's path, then a JSON Pointer (RFC 6901)
 * into it, as defs/validators.yaml defines a Finding's path. Every check,
 * core's and a package's, says where it found something this way.
 */

/**
 * A JSON Pointer from the keys that lead to a place, each escaped.
 *
 * @param {...(string|number)} keys
 * @returns {string} `/a/b~1c`, or '' for the whole document
 */
export function pointer(...keys) {
  return keys.map((key) => `/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
}

/**
 * A finding's path: the document's path, and the place within it.
 *
 * @param {{ path: string }} doc
 * @param {...(string|number)} keys - Leading to the place; none for the whole document
 * @returns {string}
 */
export function at(doc, ...keys) {
  return keys.length ? `${doc.path}#${pointer(...keys)}` : doc.path;
}

/**
 * The index of the first item a list has that `matches`, for a place named
 * by what it holds, such as a machine by its object; or the name itself when
 * none does, so the pointer still says what was meant.
 *
 * @param {Array|undefined} list
 * @param {(item: *) => boolean} matches
 * @param {string} name
 * @returns {number|string}
 */
export function indexIn(list, matches, name) {
  const index = Array.isArray(list) ? list.findIndex(matches) : -1;
  return index === -1 ? name : index;
}
