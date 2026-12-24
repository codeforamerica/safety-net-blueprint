/**
 * Context map build: a page for each context, from the domains and events
 * the contracts define. The map of every context is the home page's
 * (hub.js).
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { resolveConfig } from './resolve-config.js';
import { contextPages } from './context-page.js';

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
  const outDir = join(contentDir, 'context-map');
  mkdirSync(outDir, { recursive: true });
  readdirSync(outDir).filter((f) => f.endsWith('.html')).forEach((f) => rmSync(join(outDir, f)));
  for (const [id, html] of contextPages({ contentDir, docs, config, mapConfig: resolveConfig(docs, config) })) {
    writeFileSync(join(outDir, `domain_${id}.html`), html, 'utf8');
  }
}
