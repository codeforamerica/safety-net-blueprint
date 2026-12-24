/**
 * An operation's code sample (x-codeSamples) with the request Try it's form
 * describes filled in. A spot, an OpenAPI runtime expression in double braces
 * (`{{$request.path.applicationId}}`), takes the form's value. An optional
 * parameter left empty loses its line, and one that's required keeps its
 * spot. The body is written at its spot, or a mark is, for the page to put
 * the body it edits in its place.
 *
 * A value is escaped for where it goes in the languages Try it knows: curl
 * and TypeScript. Any other language gets values as they are, so its
 * generator places its spots where that works.
 */

/** Any spot. */
const SPOT = /\{\{\$request\.(path|query|header)\.([^}]+)\}\}/g;
const BODY = '{{$request.body}}';

/** A value inside a shell's single quotes. */
const inShellQuotes = (text) => text.replace(/'/g, `'\\''`);

/** How each language Try it knows writes a value at a spot, given what's before the spot on its line. */
const WRITERS = {
  curl: (where, value, before) => {
    // curl encodes what --data-urlencode is given; a path or query in the URL is encoded here.
    const encoded = where === 'header' || where === 'body' || /--data-urlencode '[^']*$/.test(before) ? value : encodeURIComponent(value);
    return inShellQuotes(encoded);
  },
  TypeScript: (where, value, before) => (before.endsWith("'")
    ? value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    : value),
};

/** What's left to tidy once lines are dropped, in the languages Try it knows. */
const TIDIERS = {
  // Every line but the last continues onto the next.
  curl: (lines) => lines.map((line, i) => {
    const bare = line.replace(/ \\$/, '');
    return i === lines.length - 1 ? bare : `${bare} \\`;
  }),
  // An object with nothing left in it goes, and a call left with no options has none.
  TypeScript: (lines) => lines.join('\n')
    .replace(/^\s*\w+: \{\n\s*\},\n/gm, '')
    .replace(/\(\{\n\}\)/g, '()')
    .split('\n'),
};

/**
 * @param {{ lang: string, source: string }} sample
 * @param {object} request
 * @param {Object<string, string>} request.values - Each parameter's value by "in:name", empty when not filled in
 * @param {Set<string>} request.required - The "in:name" of each required parameter
 * @param {string} [request.body] - The body, written where its spot is, its lines after the first indented as that line is
 * @param {string} [request.bodyMark] - Written at the body's spot instead, for the page to put the body in its place
 * @param {string[]} [request.headerLines] - Lines to add after the first, such as curl's credentials, with no continuation of their own
 * @returns {string}
 */
export function fillSample({ lang, source }, { values, required, body, bodyMark, headerLines = [] }) {
  const write = WRITERS[lang] ?? ((where, value) => value);
  const kept = source.split('\n').filter((line) => ![...line.matchAll(SPOT)].some(([, where, name]) => {
    const key = `${where}:${name}`;
    return where !== 'path' && !values[key] && !required.has(key);
  }));
  const filled = kept.map((line) => {
    const withValues = line.replace(SPOT, (spot, where, name, offset) => {
      const value = values[`${where}:${name}`];
      return value ? write(where, value, line.slice(0, offset)) : spot;
    });
    const at = withValues.indexOf(BODY);
    if (at < 0 || (bodyMark === undefined && body === undefined)) return withValues;
    const indent = withValues.match(/^\s*/)[0];
    const written = bodyMark ?? write('body', body, withValues.slice(0, at)).split('\n').join(`\n${indent}`);
    return withValues.slice(0, at) + written + withValues.slice(at + BODY.length);
  });
  return (TIDIERS[lang] ?? ((lines) => lines))([filled[0], ...headerLines, ...filled.slice(1)]).join('\n');
}
