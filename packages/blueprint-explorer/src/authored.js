#!/usr/bin/env node
/**
 * Authored pages build.
 *
 * Copies blueprint-explorer/authored/ into <contentDir>/authored/: the
 * Blueprint's own pages for state leadership (adoption model, executive
 * summary, architecture principles). Only for a site that asks for them, with
 * `blueprint_pages: true` in the explorer's settings, or names a folder of its own with
 * --authored: a developer portal built from the explorer has pages of its
 * own (lib/site-pages.js), and none of these.
 *
 * Performs token substitution on HTML files using values from the explorer's settings:
 *   {{project_name}}  → config.name
 *   {{repo_url}}      → the set's repository, from its package.json (or empty string)
 *   {{repo_branch}}   → HEAD, the repository's default branch
 *
 * Usage:
 *   node authored.js --content=<path>
 */

import { readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * @param {{ contentDir: string, authoredDir?: string, config?: object }} opts -
 *   config: the site's settings
 */
export function build({ contentDir, authoredDir, config }) {
  // Default authored source is the package's own authored/ directory.
  const srcDir = authoredDir ?? resolve(__dirname, '..', 'authored');

  const { name: projectName, repository, blueprint_pages: blueprintPages } = config;
  const repoUrl    = repository ?? '';
  // The repository's default branch, as a link names it.
  const repoBranch = 'HEAD';

  const outDir = join(contentDir, 'authored');
  rmSync(outDir, { recursive: true, force: true });
  if (!authoredDir && !blueprintPages) return;
  mkdirSync(outDir, { recursive: true });

  for (const file of readdirSync(srcDir)) {
    const src = join(srcDir, file);
    const dst = join(outDir, file);
    if (file.endsWith('.html')) {
      const content = readFileSync(src, 'utf8')
        .replaceAll('{{project_name}}', projectName)
        .replaceAll('{{repo_url}}',     repoUrl)
        .replaceAll('{{repo_branch}}',  repoBranch);
      writeFileSync(dst, content, 'utf8');
    } else {
      writeFileSync(dst, readFileSync(src));
    }
  }
  console.error('  wrote authored/');
}
