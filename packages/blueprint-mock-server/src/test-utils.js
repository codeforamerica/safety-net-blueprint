/**
 * Shared utilities for integration test suites.
 * Parameterized version of tests/integration/helpers.js — accepts
 * contractsDir and seedDir as parameters rather than hardcoding them.
 */

import http from 'http';
import { URL } from 'url';
import { startMockServer, stopServer, isServerRunning } from '../cli/server.js';

/**
 * The server's own view of a contract set: every API with its endpoints and
 * the base path each is mounted under.
 *
 * Re-exported for integration suites in other packages, which need to know
 * where a collection actually lives before they can request it. They used to
 * get this from blueprint-core, which no longer loads OpenAPI documents —
 * this is the same loader the server itself runs, so a test cannot disagree
 * with the routes that exist.
 */
export { loadAllSpecs } from './spec-discovery.js';

export const BASE_URL = 'http://localhost:1080';

export function fetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const requestOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
      path: urlObj.pathname + urlObj.search,
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...options.headers }
    };

    if (options.body) {
      const bodyStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      requestOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(requestOptions, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({
        ok: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode,
        statusText: res.statusMessage,
        headers: res.headers,
        json: async () => JSON.parse(data),
        text: async () => data,
      }));
    });
    req.on('error', reject);
    if (options.body) {
      const bodyStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      req.write(bodyStr);
    }
    req.end();
  });
}

export function caller(id, roles) {
  return { 'X-Caller-Id': id, 'X-Caller-Roles': Array.isArray(roles) ? roles.join(',') : roles };
}

export async function injectEvent(type, data = {}, subject = 'sub-test-1') {
  return fetch(`${BASE_URL}/platform/events`, {
    method: 'POST',
    body: {
      specversion: '1.0',
      type,
      source: '/test',
      subject,
      data,
    },
  });
}

export async function clearStubs() {
  await fetch(`${BASE_URL}/mock/stubs/events`, { method: 'DELETE' });
}

export async function clearHttpStubs() {
  await fetch(`${BASE_URL}/mock/stubs/http`, { method: 'DELETE' });
}

export async function registerHttpStub(stub) {
  return fetch(`${BASE_URL}/mock/stubs/http`, { method: 'POST', body: stub });
}

/**
 * A minimal runner for a script of checks: `test(label, fn)` runs one and
 * prints ✓ or ✗ without stopping the script, `section(title)` prints a
 * heading, and `results()` gives `{ passed, failed }`.
 *
 * @returns {{ test: (label: string, fn: () => unknown) => Promise<void>, section: (title: string) => void, results: () => { passed: number, failed: number } }}
 */
export function createTestRunner() {
  let passed = 0;
  let failed = 0;

  async function test(label, fn) {
    try {
      await fn();
      console.log(`  ✓ ${label}`);
      passed++;
    } catch (err) {
      console.log(`  ✗ ${label}`);
      console.log(`      ${err.message}`);
      failed++;
    }
  }

  function section(title) {
    console.log(`\n${'─'.repeat(60)}`);
    console.log(title);
    console.log('─'.repeat(60));
  }

  function results() {
    return { passed, failed };
  }

  return { test, section, results };
}

/** Put the running mock back to its seeded state (`POST /mock/reset`). */
export async function resetServer() {
  await fetch(`${BASE_URL}/mock/reset`, { method: 'POST' });
}

/**
 * Use the mock on port 1080, starting one on `contractsDir` (a release or a
 * contracts.json) when none is running, then reset it.
 *
 * @param {string} contractsDir
 * @param {string} [seedDir] - More mock data to load, as `--seed` does
 * @returns {Promise<boolean>} Whether this call started the server; pass it
 *   to `teardownServer`
 */
export async function setupServer(contractsDir, seedDir) {
  const isRunning = await isServerRunning().catch(() => false);
  if (!isRunning) {
    console.log('Starting mock server...');
    await startMockServer([contractsDir], seedDir);
    await new Promise(res => setTimeout(res, 1500));
    console.log('Mock server started\n');
  } else {
    console.log('Using existing mock server\n');
  }
  await fetch(`${BASE_URL}/mock/reset`, { method: 'POST' });
  return !isRunning;
}

/**
 * Stop the server `setupServer` started; leave one that was already running.
 *
 * @param {boolean} serverStartedByTests - What `setupServer` returned
 */
export async function teardownServer(serverStartedByTests) {
  if (serverStartedByTests) await stopServer(false);
}
