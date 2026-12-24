/**
 * A request written as a curl command: by Try it, for the request it's about
 * to send, and by the curl samples generator (generators/curl-samples.js),
 * for each operation's x-codeSamples.
 */

/** A word for a shell, in single quotes. */
export const shellQuote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

/** A value left for the reader to fill in, `{{...}}` or `<...>`, which isn't encoded. */
const isSpot = (value) => /^(\{\{.*\}\}|<.*>)$/.test(value);

/**
 * Query parameters go one to a line, with -G and --data-urlencode, and curl
 * encodes them. -G would send a body as parameters too, so a request with a
 * body has them in its URL instead.
 *
 * @param {object} request
 * @param {string} request.method - Upper case
 * @param {string} request.url - The address, without its query
 * @param {Array<[string, string]>} [request.query] - Each parameter's name and value, not encoded
 * @param {Object<string, string>} [request.headers]
 * @param {string} [request.type] - The body's content type, when it has a body
 * @param {string} [request.data] - The body, already a word for a shell; none without a body
 * @returns {string} The command, one option to a line
 */
export function curl({ method, url, query = [], headers = {}, type, data }) {
  const separate = query.length > 0 && data === undefined;
  const inline = query.map(([name, value]) => `${encodeURIComponent(name)}=${isSpot(value) ? value : encodeURIComponent(value)}`).join('&');
  const address = separate || !query.length ? url : `${url}?${inline}`;
  const options = [method === 'GET' ? '' : ` -X ${method}`, separate ? ' -G' : ''].join('');
  const lines = [`curl${options} ${shellQuote(address)}`];
  if (separate) for (const [name, value] of query) lines.push(`  --data-urlencode ${shellQuote(`${name}=${value}`)}`);
  for (const [name, value] of Object.entries(headers)) lines.push(`  -H ${shellQuote(`${name}: ${value}`)}`);
  if (data !== undefined) {
    lines.push(`  -H ${shellQuote(`Content-Type: ${type}`)}`);
    lines.push(`  -d ${data}`);
  }
  return lines.join(' \\\n');
}
