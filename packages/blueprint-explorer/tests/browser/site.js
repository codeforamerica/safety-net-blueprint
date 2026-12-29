/**
 * What the browser tests share: the harness's Explorer site served over
 * http, as a browser needs for its modules and the mock in the page, and
 * the installed Google Chrome to open it in.
 *
 * The site is the one the harness commits, which preflight regenerates
 * before the tests run, so it is built from the Explorer's current code.
 * Chrome is the installed one, not a browser of Playwright's own, so
 * nothing is downloaded: GitHub's runners and most developers' machines
 * have it.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { chromium } from 'playwright-core';
import { explorerDir } from '@codeforamerica/blueprint-harness/paths.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.yaml': 'text/yaml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wasm': 'application/wasm',
};

/**
 * Serve a folder of files on a free port on this machine.
 *
 * @param {string} root - The folder
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export async function serve(root) {
  const server = createServer(async (request, response) => {
    let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/**
 * The harness's site, served, and Chrome to open it in. Call close at the
 * end. A page's errors fail the test that opened it: `errors` collects them.
 *
 * @returns {Promise<{ open: (path: string) => Promise<import('playwright-core').Page>, errors: string[], close: () => Promise<void> }>}
 */
export async function explorer() {
  const site = await serve(explorerDir);
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  const open = async (path) => {
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(`${path}: ${error.message}`));
    await page.goto(new URL(path, site.url).href);
    return page;
  };
  const close = async () => { await browser.close(); await site.close(); };
  return { open, errors, close };
}
