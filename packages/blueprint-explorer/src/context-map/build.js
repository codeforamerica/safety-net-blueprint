/**
 * Context map build: the domains and events from the contracts, the overview
 * drawn, and a page for each context.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { resolveConfig } from './resolve-config.js';
import { renderContextMap } from './render.js';
import { contextPages } from './context-page.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const node = process.execPath;

/**
 * @param {{ contentDir: string, docs: import('@codeforamerica/blueprint-core').Doc[], config: object }} opts -
 *   docs: the build; config: the site's settings
 */
export function build({ contentDir, docs, config }) {
  // The diagram's title, from the site's name.
  const mapConfig = { title: `${config.name} — Context Map` };
  const outDir = resolve(contentDir, 'context-map');

  const enrichedConfig = resolveConfig(docs, config);

  // Render SVG fragments to a temp dir, then build HTML into outDir.
  // Using a temp dir avoids writing intermediate fragments into the content tree.
  const fragDir = mkdtempSync(join(tmpdir(), 'context-map-'));
  try {
    renderContextMap(enrichedConfig, mapConfig, fragDir);
    execFileSync(node, [
      resolve(__dirname, 'build-html.js'),
      fragDir, outDir, `--name=${config.name}`,
    ], { stdio: ['ignore', process.stderr, process.stderr] });
  } finally {
    rmSync(fragDir, { recursive: true, force: true });
  }
  for (const [id, html] of contextPages({ docs, config, mapConfig: enrichedConfig })) {
    writeFileSync(join(outDir, `domain_${id}.html`), html, 'utf8');
  }
}
