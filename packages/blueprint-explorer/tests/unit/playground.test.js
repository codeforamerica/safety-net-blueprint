/**
 * The playground: the page it writes for each package's demos, what it gives
 * them, and the scheduler it runs beside the mock.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discover, load } from '@codeforamerica/blueprint-core';
import { buildDir } from '@codeforamerica/blueprint-harness/paths.js';
import { durationMs, dueAt, callbackOf, runScheduler } from '../../src/try-it/scheduler.js';
import { settingFiles } from '../../src/lib/package-settings.js';
import { build, demoPackages } from '../../src/playground/build.js';

describe('the scheduler a page runs beside its mock', () => {
  it('reads a duration, and when a timer asked for after one is due', () => {
    assert.equal(durationMs('PT30S'), 30_000);
    assert.equal(durationMs('P1DT1H'), 90_000_000);
    assert.equal(durationMs('PT'), null);
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAfter: 'PT1M' } }), Date.parse('2026-10-12T10:01:00Z'));
    assert.equal(dueAt({ time: '2026-10-12T10:00:00Z', data: { fireAt: '2026-10-12T11:00:00Z' } }), Date.parse('2026-10-12T11:00:00Z'));
  });

  it('publishes the callback a timer names: about the same subject, caused by the request, with the timer in its data', () => {
    const request = { id: 'e1', subject: 't1', traceparent: 'tp', data: { timerId: 'idle', callback: { event: 'transcription.transcript.idle_timeout', data: { reason: 'quiet' } } } };
    assert.deepEqual(callbackOf(request), {
      specversion: '1.0', type: 'transcription.transcript.idle_timeout', source: '/scheduler', subject: 't1', traceparent: 'tp',
      causationid: 'e1', data: { reason: 'quiet', timerId: 'idle' },
    });
    assert.equal(callbackOf({ id: 'e2', data: { timerId: 'x' } }), null);
  });

  it('fires a timer when it is due, through publishEvent, and not one cancelled', async () => {
    const now = new Date().toISOString();
    const events = [
      { id: 'a', type: 'platform.timer.requested', time: now, subject: 's', data: { timerId: 'soon', fireAfter: 'PT0S', callback: { event: 'x.fired' } } },
      { id: 'b', type: 'platform.timer.requested', time: now, subject: 's', data: { timerId: 'gone', fireAfter: 'PT0S', callback: { event: 'x.gone' } } },
      { id: 'c', type: 'platform.timer.cancelled', time: now, data: { timerId: 'gone' } },
    ];
    const published = [];
    const fetch = async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/platform/events' && request.method === 'GET') return Response.json({ items: events });
      if (pathname === '/platform/events' && request.method === 'POST') { published.push(await request.json()); return Response.json({}, { status: 201 }); }
      // An event stream with nothing more to say.
      return new Response('', { headers: { 'content-type': 'text/event-stream' } });
    };
    const operations = new Map([
      ['listEvents', { method: 'GET', path: '/platform/events' }],
      ['streamEvents', { method: 'GET', path: '/platform/events/stream' }],
      ['publishEvent', { method: 'POST', path: '/platform/events' }],
    ]);
    const stop = runScheduler({ fetch, operations });
    await new Promise((settle) => setTimeout(settle, 50));
    stop();
    assert.deepEqual(published.map((event) => event.type), ['x.fired']);
  });
});

describe("the playground's page for a package's demos", () => {
  const docs = () => discover(buildDir).map(load);

  it('finds the files a set\'s settings for a package name, where its settings schema says a value is a uri-reference', () => {
    assert.deepEqual(settingFiles(docs(), '@codeforamerica/contracts-transcription'), [{ at: ['playground', 'sample'], path: 'explorer/samples/rosa.m4a' }]);
    assert.deepEqual(settingFiles(docs(), '@codeforamerica/contracts-decision-support'), []);
  });

  it("writes a page for each package that offers demos, its demos bundled, its settings' files as data: URLs", async () => {
    const all = docs();
    assert.deepEqual(demoPackages(all).map(({ name, domain }) => [name, domain]), [['@codeforamerica/contracts-transcription', 'transcription']]);
    const contentDir = mkdtempSync(join(tmpdir(), 'playground-'));
    try {
      // What the site's build would have put there: the mock, and the files the settings name.
      mkdirSync(join(contentDir, 'mock'), { recursive: true });
      writeFileSync(join(contentDir, 'mock', 'mock.js'), '');
      mkdirSync(join(contentDir, 'explorer', 'samples'), { recursive: true });
      writeFileSync(join(contentDir, 'explorer', 'samples', 'rosa.m4a'), 'audio');
      const quiet = console.error; console.error = () => {};
      try { await build({ contentDir, docs: all }); } finally { console.error = quiet; }
      const page = readFileSync(join(contentDir, 'playground', 'transcription.html'), 'utf8');
      assert.ok(existsSync(join(contentDir, 'playground', 'transcription.js')), 'its demos, bundled');
      assert.ok(!existsSync(join(contentDir, 'playground', 'index.html')), 'no page across packages');
      assert.deepEqual([...page.matchAll(/data-demo="([^"]+)"/g)].map((match) => match[1]), ['conversation'], 'a place for each of its demos');
      const settings = JSON.parse(page.match(/<script type="application\/json" id="demo-settings">([^<]*)<\/script>/)[1]);
      assert.equal(settings.playground.sample, `data:audio/mp4;base64,${Buffer.from('audio').toString('base64')}`);
      assert.equal(settings.playground.typed, '7a1e0c2d-0000-4000-8000-0000000000b3');
      assert.match(page, /<h1>A conversation<\/h1>[\s\S]*See it step by step: <a href="\.\.\/scenarios\/transcription\.html#tour=/, 'the scenarios about its context, on its Guides page, under its title');
      const menu = page.slice(page.indexOf('id="sidebar'), page.indexOf('id="content"'));
      // The site's menu already has it under its domain, and it has one demo, so its own menu is empty.
      assert.match(menu, /<!-- page menu --><div class="page-nav"><\/div><!-- \/page menu -->/, 'one demo: nothing under it in the menu');
      assert.match(page, /<section class="pg-demo-section" id="demo-conversation">/, 'each demo has a place to link to');
    } finally {
      rmSync(contentDir, { recursive: true, force: true });
    }
  });
});

describe("the fetch a playground's app is given", () => {
  it('sends a call to the APIs to the mock, and anything else, such as a recording in a data: URL, to the browser', async () => {
    const { appFetch } = await import('../../src/playground/host.js');
    const { ORIGIN } = await import('../../src/try-it/start-mock.js');
    const sent = [];
    const fetch = appFetch(async (request) => { sent.push(['mock', request.url]); return new Response(); }, async (request) => { sent.push(['browser', request.url]); return new Response(); });
    await fetch(`${ORIGIN}/transcription/transcripts`, { method: 'POST', body: '{}' });
    await fetch('data:audio/mp4;base64,AAAA');
    assert.deepEqual(sent, [['mock', `${ORIGIN}/transcription/transcripts`], ['browser', 'data:audio/mp4;base64,AAAA']]);
  });
});
