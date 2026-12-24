/**
 * A site's own script, on every page of a built explorer.
 *
 * The explorer's pages are generated, so a site can't edit them, and
 * The Explorer's settings are data, so they can't hold a function. `script` in them
 * names a JavaScript file, relative to the set's blueprint.yaml, that every page loads,
 * the site's own pages too: where a developer portal puts what only code can do,
 * such as a routing handler that adds the visitor's sign-in token
 * (BlueprintExplorer.routing, read by try-it/start-mock.js).
 *
 * The tag goes in at the end of the page, as an ordinary script, so it runs
 * while the page loads: before the deferred scripts that start the mock.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { pagesUnder } from './paths.js';

const MARK = '<!-- the site\'s own script -->';

/**
 * Load the script the settings name on every page of a built explorer, where
 * it isn't yet. Nothing to do when they name none.
 *
 * @param {string} contentDir - The built explorer
 * @param {object} config - The site's settings
 * @throws {Error} When the settings name a script that isn't there
 */
export function addSiteScript(contentDir, config) {
  const { script } = config;
  if (!script) return;
  if (!existsSync(join(contentDir, script))) {
    throw new Error(`The Explorer's settings name script: ${script}, but ${join(contentDir, script)} doesn't exist.`);
  }
  for (const page of pagesUnder(contentDir)) {
    const html = readFileSync(page, 'utf8');
    if (html.includes(MARK) || !html.includes('</body>')) continue;
    const root = '../'.repeat(relative(contentDir, page).split(sep).length - 1);
    // Where the script registers what it sets, so it needn't make the object.
    const added = `${MARK}
<script>globalThis.BlueprintExplorer ??= {};</script>
<script src="${root}${script}"></script>`;
    const at = html.lastIndexOf('</body>');
    writeFileSync(page, `${html.slice(0, at)}${added}\n${html.slice(at)}`);
  }
}
