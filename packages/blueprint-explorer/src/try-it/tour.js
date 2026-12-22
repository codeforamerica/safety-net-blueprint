/**
 * A scenario walkthrough: one Arazzo document's workflows, run a step at a
 * time against the mock, with its steps listed down one side and the step in
 * view on the other — what it sends, which schemas say so, what came back,
 * what it checked, and what to notice. The Scenarios page (page.html) shows
 * one for whichever of the set's scenarios is picked; another page can show
 * one in a container of its own.
 *
 * Each walkthrough keeps its own run, so two can be on one page. Everything it
 * needs from the page comes in as options: the documents, the fetch its steps
 * are sent with, and the operations a step can call.
 */

import { startScenario } from '@codeforamerica/blueprint-mock-server/server';
import { asYaml, essential } from './contract-yaml.js';
import { awayFrom } from './routing.js';
import { loggedFetch } from './activity.js';
import { mockChanged } from './control-panel.js';

/**
 * The walkthrough's styles. The list and the stage it is mounted in carry the
 * classes `tour-list` and `tour-stage`. Its colors and fonts are custom
 * properties it defines on the page (--ink, --muted, --faint, --line, --bg,
 * --card, --accent, --ok, --bad, --warm, --mono).
 */
export const TOUR_STYLE = `
  /* The walkthrough's colors and type, which the scenarios page uses for itself too. */
  :root {
    --ink: #1a1a1a; --muted: #555; --faint: #888; --line: #e2e2e2;
    --bg: #fafafa; --card: #fff; --accent: #2b6cb0; --ok: #2f7a3f; --bad: #b02b2b;
    --warm: #8a6d3b;
    --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;
  }
  .op {
    display: block; width: 100%; text-align: left; border: 0; background: none;
    font: inherit; font-size: .8rem; cursor: pointer; color: var(--muted);
    padding: .22rem .45rem; border-radius: 4px; line-height: 1.35;
  }
  .op:hover { background: #f1f4f8; color: var(--ink); }
  .op.here { background: #eef4fb; color: var(--accent); font-weight: 600; }
  .steps { counter-reset: none; list-style: none; padding-left: 0; }
  .op.step { padding: .34rem .45rem; font-size: .84rem; display: flex; gap: .2rem; align-items: baseline; }
  /* A long title wraps under itself, not under its number. */
  .op.step .n { flex: none; }
  .op.step .title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  /* How a step travels: an HTTP call, or an event on the stream. */
  .via {
    flex: none; align-self: center; font-family: var(--mono); font-size: .62rem; font-weight: 600;
    padding: 0 .3rem; border-radius: 3px; border: 1px solid; line-height: 1.5;
  }
  .via-http { color: #555; background: #f2f2f2; border-color: #dcdcdc; }
  .via-event { color: #24613a; background: #e7f4ea; border-color: #bcdcc5; }
  /* Something the step can't show, which a "Not shown:" bullet names. */
  .via-workflow { color: #1f4f86; background: #e6f0fb; border-color: #b9d2ef; }
  .panel ol.inner { margin: .6rem 0 0; padding-left: 0; list-style: none; font-size: .88rem; }
  .panel ol.inner li { margin: .15rem 0; }
  .panel ol.inner .tag { margin-left: .4rem; }
  .via-gap { color: #8a5a00; background: #fdf3dc; border-color: #ecd49a; }
  .via-stub { color: #777; background: transparent; border-style: dashed; border-color: #c8c8c8; }
  /* Setup, not the flow: there to be skipped by eye. */
  .op.step.stub .title { color: var(--faint); }
  .op.step .title .between { display: block; font-size: .74rem; color: var(--faint); margin-top: .05rem; }
  .op.step .title .between b { font-weight: 600; color: var(--actor-ink, inherit); }
  .panel .kindline .via { margin-left: .4rem; letter-spacing: 0; text-transform: none; }
  /* A tour in sections — one workflow each — names each where it starts. */
  .steps .section {
    margin: .8rem 0 .2rem .45rem; font-size: .78rem; font-weight: 700; color: var(--ink);
    line-height: 1.35;
  }
  .steps .section:first-child { margin-top: .2rem; }
  .steps .section-link {
    all: unset; cursor: pointer; font: inherit; color: inherit;
  }
  .steps .section-link:hover, .steps .section-link:focus-visible { text-decoration: underline; }
  .steps .section-link .count { font-weight: 400; color: var(--faint); font-family: var(--mono); font-size: .7rem; }
  /* A branched scenario's two lists: the main path, and the other situations. */
  .steps .branch {
    margin: 1rem 0 .1rem .45rem; font-size: .68rem; font-weight: 700; letter-spacing: .06em;
    text-transform: uppercase; color: var(--muted);
  }
  .steps .branch:first-child { margin-top: .2rem; }
  .steps .branch-toggle { all: unset; cursor: pointer; font: inherit; letter-spacing: inherit; color: inherit; }
  .steps .branch-toggle:hover, .steps .branch-toggle:focus-visible { color: var(--accent); }
  .steps .branch-toggle .count { letter-spacing: 0; text-transform: none; font-weight: 400; color: var(--faint); font-family: var(--mono); }
  /* What a list down the side holds: the branches, or a branch's workflows. */
  .steps .caption {
    margin: .7rem 0 .1rem .45rem; font-size: .62rem; font-weight: 600; letter-spacing: .06em;
    text-transform: uppercase; color: var(--faint);
  }
  .steps .section.here .section-link { color: var(--accent); }
  /* A workflow's name, with a button at the right that runs all of it. */
  .steps .section { display: flex; align-items: baseline; gap: .5rem; }
  .steps .section .section-link { flex: 1; }
  .steps .workflow-run {
    flex: none; font: inherit; font-size: .68rem; font-weight: 600; color: var(--muted);
    background: none; border: 1px dashed var(--line); border-radius: 4px; padding: .05rem .4rem; cursor: pointer;
  }
  .steps .workflow-run:hover, .steps .workflow-run:focus-visible { color: var(--accent); border-color: var(--accent); border-style: solid; }
  .steps .workflow-run:disabled { opacity: .6; cursor: progress; }
  .panel ul.situations { list-style: none; padding: 0; margin: .4rem 0 0; }
  .panel ul.situations li { margin: 0 0 .45rem; }
  .panel ul.situations .section-link {
    all: unset; cursor: pointer; color: var(--accent); font-weight: 600;
  }
  .panel ul.situations .section-link:hover, .panel ul.situations .section-link:focus-visible { text-decoration: underline; }
  .panel ul.situations .about { display: block; color: var(--muted); font-size: .85rem; }
  .tour-stage > h2.section-heading { margin: 1.6rem 0 .6rem; font-size: 1.05rem; color: var(--ink); }
  .tour-stage > h2.section-heading .kicker {
    display: block; font-size: .68rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted);
  }
  .tour-stage > .note { color: var(--muted); font-size: .9rem; margin: 0 0 .9rem; max-width: 46rem; }
  .tour-stage > ul.note { padding-left: 1.1rem; }
  .tour-stage > ul.note li { margin: 0 0 .25rem; }
  .panel .sectionline { margin: 0 0 .2rem; font-size: .8rem; font-weight: 600; color: var(--muted); }
  .op .n {
    font-family: var(--mono); font-size: .7rem; color: var(--faint);
    display: inline-block; min-width: 2.6rem;
  }
  .op.step.here .n { color: var(--accent); }
  /* The step picked on the whole page, matching its place in the list. */
  .tour-stage > .panel.here { outline: 2px solid var(--accent); outline-offset: 2px; }
  .panel .watch {
    margin: 1rem 0 0; padding: .8rem 1rem .9rem; font-size: .9rem; color: var(--ink);
    background: #f4f9f4; border: 1px solid #d6e8d6; border-radius: 4px; max-width: 48rem;
  }
  .yours { margin: .8rem 0; padding: .6rem .8rem; border-left: 3px solid var(--accent); background: #eef4fb; }
  .yours-title { margin: 0 0 .3rem; font-weight: 600; }
  .watch-title {
    margin: 0 0 .5rem; font-size: .68rem; letter-spacing: .06em; text-transform: uppercase;
    font-weight: 700; color: var(--ok);
  }
  .panel .watch ul { margin: 0; padding-left: 1.1rem; }
  /* The anchor for the cards below: they span the bullet rather than hang
     off the word, so one near the right-hand edge has nowhere to overflow
     to and every card opens in the same place. */
  .panel .watch li { margin: 0 0 .45rem; line-height: 1.55; position: relative; }
  .panel .watch li:last-child { margin-bottom: 0; }
  .panel .watch code { background: #e4efe4; padding: .08em .3em; border-radius: 3px; }
  li:has(> .ref) { position: relative; }
  .actors { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; margin: .1rem 0 .55rem; }
  .actors .who {
    font-size: .68rem; letter-spacing: .05em; text-transform: uppercase; font-weight: 700;
    color: var(--muted); margin-right: .25rem;
  }
  .actors .then { color: var(--faint); font-size: .85rem; }
  .actors .ref > .actor {
    display: inline-block; padding: .12rem .55rem; border-radius: 999px; font-size: .8rem; font-weight: 600;
    background: var(--actor-bg); color: var(--actor-ink); border: 1px solid var(--actor-line);
    cursor: help; outline: none;
  }
  .actors .ref > .actor:hover, .actors .ref > .actor:focus { box-shadow: 0 0 0 2px var(--actor-line); }
  .actors .ref .card { max-width: 26rem; right: auto; font-size: .82rem; color: var(--ink); }
  .actor-0 { --actor-bg: #e6f0fb; --actor-ink: #1f4f86; --actor-line: #b9d2ef; }
  .actor-1 { --actor-bg: #e7f4ea; --actor-ink: #24613a; --actor-line: #bcdcc5; }
  .actor-2 { --actor-bg: #f6ecdf; --actor-ink: #7a4f17; --actor-line: #e6cfac; }
  .actor-3 { --actor-bg: #f1e8f6; --actor-ink: #5d2f7a; --actor-line: #d7c2e4; }
  .actor-4 { --actor-bg: #fbe9e9; --actor-ink: #8a2a2a; --actor-line: #efc4c4; }
  .actor-5 { --actor-bg: #e9f3f4; --actor-ink: #205a60; --actor-line: #bddadd; }
  .ref > code {
    border-bottom: 1px dotted var(--ok); cursor: help; outline: none;
  }
  .ref > code:hover, .ref > code:focus { background: #cfe4cf; }
  .ref .card {
    display: none; position: absolute; left: 0; right: 0; top: calc(100% + .25rem);
    z-index: 5; background: var(--card); border: 1px solid #cfd6de; border-radius: 4px;
    box-shadow: 0 8px 20px rgba(0, 0, 0, .13); padding: .55rem .7rem .6rem;
  }
  .ref:hover .card, .ref:focus-within .card { display: block; }
  .ref .card .excerpt {
    margin: 0; background: #fcfbf7; border-color: #e6ded0; border-left: 3px solid var(--warm);
    max-height: 18rem; font-size: .73rem;
  }
  .ref .card .whole {
    display: inline-block; margin: .45rem 0 0; font-family: var(--mono); font-size: .7rem;
    color: var(--accent); text-decoration: none; border-bottom: 1px dotted currentColor;
  }
  .ref .card code { background: none; padding: 0; }
  .op .n.run { color: var(--ok); font-weight: 700; }
  .op .n.failed { color: var(--bad); font-weight: 700; }
  .steps .outcome { margin: .3rem 0 .2rem .45rem; font-size: .8rem; font-weight: 600; color: var(--ok); }
  .steps .outcome.failed { color: var(--bad); }
  .to-come { margin: .5rem 0 0 .45rem; font-size: .78rem; color: var(--faint); font-style: italic; }
  .row { display: flex; gap: .6rem; align-items: center; flex-wrap: wrap; }
  /* The other way through: dashed, because it is the alternative route and
     should not compete with the step you are being offered. */
  button.run-all {
    font: inherit; font-size: .8rem; cursor: pointer; padding: .4rem .8rem;
    border-radius: 4px; border: 1px dashed #c3cdd8; background: var(--card); color: var(--muted);
  }
  button.run-all:hover { color: var(--accent); border-color: var(--accent); border-style: solid; }
  button.run-all:disabled { opacity: .6; cursor: progress; }
  .tour-list button.run-all { display: block; width: 100%; margin: .7rem 0 .3rem; }
  .tour-list .branch-run button.run-all { margin: .35rem 0 .2rem; }
  .pager {
    display: flex; gap: .6rem; align-items: center; justify-content: space-between;
    margin-top: 1rem;
  }
  .pager .step-back {
    font: inherit; font-size: .82rem; cursor: pointer; padding: .35rem .8rem;
    border-radius: 4px; border: 1px solid var(--line); background: var(--card); color: var(--muted);
  }
  .pager .step-back:hover { color: var(--ink); border-color: #cfd6de; }
  .panel .runs { display: flex; gap: .6rem; flex-wrap: wrap; margin-top: .8rem; padding-top: .8rem; border-top: 1px solid var(--line); }
  /* Pushed right when it is the only one, so it sits where it always sits. */
  .pager .next-step { margin-left: auto; }
  /* The steps either side's titles, however long, wrap inside their buttons. */
  .pager button { max-width: 48%; text-align: left; line-height: 1.35; }

  .panel {
    background: var(--card); border: 1px solid var(--line); border-radius: 6px;
    padding: 1.1rem 1.2rem; margin: 0 0 1.2rem;
  }
  .panel .kindline {
    font-size: .68rem; letter-spacing: .05em; text-transform: uppercase;
    font-weight: 700; color: var(--accent); margin: 0 0 .25rem;
  }
  .panel h2 { font-size: 1.05rem; margin: 0 0 .2rem; }
  .panel .about {
    color: var(--muted); font-size: .9rem; margin: 0 0 .8rem; padding: 0 0 .8rem;
    border-bottom: 1px solid var(--line); max-width: 46rem;
  }
  .panel .path { font-family: var(--mono); font-size: .82rem; color: var(--accent); margin: 0 0 .7rem; }
  .panel .note { color: var(--muted); font-size: .9rem; margin: 0 0 .9rem; max-width: 46rem; }
  .panel ul.note { padding-left: 1.1rem; }
  .panel ul.note li { margin: 0 0 .25rem; }
  .panel .path .reference { font: .74rem/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; margin-left: .8rem; }
  .panel .cited {font-family: var(--mono); font-size: .74rem; color: var(--faint); margin: 0 0 .9rem; }
  .panel .cited code { background: #eef2f6; color: var(--ink); padding: .08em .3em; border-radius: 3px; }
  .panel .cited a { color: var(--accent); text-decoration: none; border-bottom: 1px dotted currentColor; }
  .panel .cited a:hover { border-bottom-style: solid; }

  label.field { display: block; margin: 0 0 .7rem; font-size: .82rem; color: var(--muted); }
  label.field > span { display: block; margin-bottom: .22rem; }
  .shape { margin: .9rem 0 .25rem; }
  .shape > summary {
    cursor: pointer; list-style: none;
    font-family: var(--mono); font-size: .74rem; color: var(--faint);
  }
  .shape > summary::-webkit-details-marker { display: none; }
  .shape > summary::before { content: '▸ '; }
  .shape[open] > summary::before { content: '▾ '; }
  .shape > summary:hover { color: var(--accent); }
  .shape code { background: #eef2f6; color: var(--ink); padding: .08em .3em; border-radius: 3px; }
  .shape .excerpt {
    margin: .4rem 0 0; background: #fcfbf7; border-color: #e6ded0; border-left: 3px solid var(--warm);
    max-height: 22rem; font-size: .74rem;
  }
  .shape .whole {
    display: inline-block; margin: .4rem 0 0; font-family: var(--mono); font-size: .72rem;
    color: var(--accent); text-decoration: none; border-bottom: 1px dotted currentColor;
  }
  label.field .shape { margin-top: 0; }
  label.field code { background: #eef2f6; padding: .08em .3em; border-radius: 3px; }
  label.field a { color: var(--accent); text-decoration: none; border-bottom: 1px dotted currentColor; }
  input[type=text], select, textarea {
    width: 100%; font-family: var(--mono); font-size: .8rem; padding: .4rem .5rem;
    border: 1px solid var(--line); border-radius: 4px; background: #fcfcfc; color: var(--ink);
  }
  textarea { min-height: 9rem; resize: vertical; line-height: 1.5; }
  textarea.fixed { background: var(--color-base-lightest); color: var(--muted); cursor: default; }
  /* The parts of a body that is not JSON, listed rather than serialized:
     there is no text form of a multipart request worth showing anybody. */
  pre.parts { background: var(--color-base-lightest); border-color: var(--line); color: var(--muted); }
  input[type=file] { font: inherit; font-size: .8rem; color: var(--muted); }

  button.primary {
    font: inherit; font-size: .85rem; cursor: pointer; padding: .4rem 1rem;
    border-radius: 4px; border: 1px solid var(--accent); background: var(--accent); color: #fff;
  }
  button.primary:disabled { opacity: .45; cursor: not-allowed; }
  button.primary:disabled[data-done] { opacity: .6; }

  pre {
    margin: .8rem 0 0; padding: .7rem .8rem; max-height: 26rem; overflow: auto;
    background: #f7f9fc; border: 1px solid #dbe4f0; border-radius: 4px;
    font-family: var(--mono); font-size: .76rem; line-height: 1.5; white-space: pre-wrap;
  }
  pre .label {
    display: block; font-family: inherit; font-size: .68rem; letter-spacing: .04em;
    text-transform: uppercase; color: var(--accent); margin-bottom: .35rem; font-weight: 600;
  }
  pre .label code { font-family: var(--mono); text-transform: none; letter-spacing: 0; }
  pre .label a { color: inherit; text-transform: none; letter-spacing: 0; border-bottom: 1px dotted currentColor; text-decoration: none; }
  pre.bad { background: #fdf6f6; border-color: #eccfcf; }
  /* A scenario's steps: what each called, what came back, what it checked. */
  .tour-picker { display: block; margin: 0 0 .8rem; }
  .tour-picker span { display: block; font-size: .72rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin-bottom: .25rem; }
  .tour-picker select { width: 100%; }
  .tour-choice { margin: 0 0 .8rem; }
  .tour-choice .tour-picker { margin-bottom: .4rem; }
  .start-over { font: 600 12px system-ui, sans-serif; padding: .3rem .7rem; border-radius: 4px; border: 1px solid var(--color-primary); background: #fff; color: var(--color-primary); cursor: pointer; }
  .start-over:disabled { opacity: .5; cursor: default; }
  ul.checks { list-style: none; padding: 0; margin: .5rem 0 0; font-family: var(--mono); font-size: .78rem; }
  ul.checks .passed { color: var(--ok); }
  ul.checks .failed { color: var(--bad); }
  pre.bad .label { color: var(--bad); }
`;

const el = (tag, text = '', className = '') => {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  if (className) node.className = className;
  return node;
};

// ── Reading a scenario ──────────────────────────────────────────────────────

/** The file name a path or URL ends in. */
export const fileNameOf = (path) => String(path ?? '').split(/[?#]/)[0].split('/').pop();

/** The set's Arazzo documents, found by contract type. */
const arazzoDocs = (docs) => docs.filter((doc) => doc.type === 'arazzo');

/**
 * The set's Arazzo scenarios: every Arazzo document but one that others name
 * as a source of type arazzo, which holds workflows they run, and runs inside
 * them, not on its own.
 *
 * @param {object[]} docs - every document in the set
 * @returns {object[]}
 */
export const scenarios = (docs) => {
  const all = arazzoDocs(docs);
  const runIn = new Set(all.flatMap((doc) => (doc.content.sourceDescriptions ?? [])
    .filter((source) => source.type === 'arazzo').map((source) => fileNameOf(source.url))));
  return all.filter((doc) => !runIn.has(fileNameOf(doc.relativePath)));
};

/**
 * A URL with its query as a person writes it — `q=status:proposed -category:*`
 * — not as it's encoded to send, `q=status%3Aproposed+-category%3A*`. The
 * request itself is sent encoded.
 */
const asWritten = (url) => {
  const at = url.indexOf('?');
  if (at === -1) return url;
  const query = [...new URLSearchParams(url.slice(at + 1))].map(([name, value]) => `${name}=${value}`).join('&');
  return `${url.slice(0, at)}?${query}`;
};

/** A section's name: its workflow's summary, or its id. */
const sectionOf = (workflow) => workflow.summary ?? workflow.workflowId;

/**
 * Every step of a scenario, in order, across its workflows — but for a
 * workflow another step runs (`workflowId`), which shows inside that step.
 */
const calledWorkflows = (doc) => new Set((doc.content.workflows ?? []).flatMap((workflow) => (workflow.steps ?? []).map((step) => step.workflowId).filter(Boolean)));
const tourWorkflows = (doc) => {
  const called = calledWorkflows(doc);
  return (doc.content.workflows ?? []).filter((workflow) => !called.has(workflow.workflowId));
};

/**
 * The workflows a scenario walks. One whose workflows say which branch
 * they're on (`x-branch: main` or `other`) has two lists: the main path, and
 * the other situations. A workflow on a branch is walked even when a step runs
 * it too — the main path's opening, which each other situation starts with.
 * Another scenario has one list: every workflow no step runs.
 */
const isBranched = (doc) => (doc.content.workflows ?? []).some((workflow) => workflow['x-branch']);
const BRANCH_NAMES = { main: 'Main path', other: 'Other situations' };
const BRANCH_PHRASES = { main: 'the main path', other: 'other situations' };

/** The workflows a run of these runs: them and what they depend on, in the document's order. */
const runOrder = (doc, ids) => {
  const all = doc.content.workflows ?? [];
  const wanted = new Set();
  const want = (id) => {
    if (wanted.has(id)) return;
    wanted.add(id);
    for (const dependency of all.find((workflow) => workflow.workflowId === id)?.dependsOn ?? []) want(dependency);
  };
  ids.forEach(want);
  return all.filter((workflow) => wanted.has(workflow.workflowId));
};

/**
 * A step's title and key points, from its description: the first paragraph is
 * the title, and the bullets after it are what to notice. Standard Arazzo — a
 * description is CommonMark — so any tool shows the same text.
 */
const describe = (step) => {
  const [first = '', ...rest] = String(step.description ?? '').split(/\n\s*\n/);
  const points = rest.join('\n\n').split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2));
  return { title: first.trim().replace(/\s+/g, ' ') || step.stepId, points };
};

/** How a step travels: `event` for a message on the event stream; `http` for a call. */
const transportOf = (step) => {
  if (step.workflowId !== undefined) return 'workflow';
  if (step.action === undefined && step.channelPath === undefined) return 'http';
  return 'event';
};
const TRANSPORT_TAGS = { http: 'HTTP', event: 'Event', workflow: 'Steps' };

/** What a step can't show: its description's bullets that start "Not shown:". */
const notShown = (step) => describe(step).points.filter((point) => /^Not shown:/.test(point));
const gapTag = (step) => {
  const gaps = notShown(step);
  if (gaps.length === 0) return null;
  const tag = el('span', 'Gap', 'via via-gap');
  tag.title = gaps.join('\n');
  return tag;
};

/** Whether a step calls the mock's own routes, as one standing in for an adapter or a service does. */
const isStub = (doc, step) => {
  const named = /^\$sourceDescriptions\.([^.]+)\./.exec(step.operationId ?? '');
  const source = named && (doc.content.sourceDescriptions ?? []).find((candidate) => candidate.name === named[1]);
  return Boolean(source && /\/mock\/mock-openapi\.yaml$/.test(String(source.url)));
};

/**
 * Who a step is between, for the list down the side: its `x-actors` in order,
 * `Client → Session`, each in its own color. A stub names the one part it
 * stands in for, `Adapter (stub)`. None for any other step that names one or none.
 */
const betweenLine = (doc, step) => {
  const known = actorsOf(doc);
  const order = [...known.keys()];
  const ids = (step['x-actors'] ?? []).filter((id) => known.has(id));
  const stub = isStub(doc, step);
  if (ids.length < (stub ? 1 : 2)) return null;
  const line = el('span', '', 'between');
  ids.forEach((id, i) => {
    if (i > 0) line.append(' → ');
    line.append(el('b', known.get(id).name.replace(/^The (.)/, (_, c) => c.toUpperCase()), `actor-${order.indexOf(id) % 6}`));
  });
  if (stub) line.append(' (stub)');
  return line;
};

/**
 * Who acts in a scenario, from its `info.x-actors`: each an id, a name and a
 * description. A step names its own in `x-actors` in the order they act,
 * and the page shows them in that order, A → B, each name
 * hovering its description.
 */
const actorsOf = (doc) => new Map((doc.content.info?.['x-actors'] ?? []).map((actor) => [actor.id, actor]));

const actorLine = (doc, ids, { label = 'Who', join = '→' } = {}) => {
  const known = actorsOf(doc);
  const order = [...known.keys()];
  const named = (ids ?? []).filter((id) => known.has(id));
  if (named.length === 0) return null;
  const line = el('p', '', 'actors');
  line.append(el('span', label, 'who'));
  named.forEach((id, i) => {
    if (i > 0) line.append(el('span', join, 'then'));
    const actor = known.get(id);
    // One color per actor, by its place in the list, so it looks the same on every step.
    const chipped = el('span', '', `ref actor-${order.indexOf(id) % 6}`);
    const name = el('span', actor.name, 'actor');
    name.tabIndex = 0;
    const card = el('span', '', 'card');
    card.append(el('span', actor.description ?? ''));
    chipped.append(name, card);
    line.append(chipped);
  });
  return line;
};

/** The headers a step sends that matter to it — an Idempotency-Key, say; not who is calling. */
const headersWorthShowing = (headers) => Object.entries(headers ?? {})
  .filter(([name]) => !/^(content-type|x-caller-id|x-caller-roles)$/i.test(name))
  .map(([name, value]) => `${name}: ${value}`);

// ── The groups ──────────────────────────────────────────────────────────────

/**
 * Operations in dependency order, which is the order a reader has to meet
 * them in: a composition needs a record to project, a transition needs a
 * record already in a particular state.
 */
const GROUPS = [
  {
    id: 'resources',
    title: 'Resources',
    about: 'Create, read, search and change records. The part of an API everyone already knows.',
    holds: (kind) => ['collection', 'create', 'item', 'upload'].includes(kind),
  },
  {
    id: 'compositions',
    title: 'Compositions',
    about: 'A shape nothing stores, assembled on read from wherever the pieces live.',
    holds: (kind) => kind === 'composition',
  },
  {
    id: 'behavior',
    title: 'Behavior',
    about: 'Not fields you set — moves the contract allows, and only from where it says.',
    holds: (kind) => kind === 'transition',
  },
  {
    id: 'rules',
    title: 'Rules',
    about: 'Policy the system evaluates, with the thresholds declared as inputs.',
    holds: (kind) => kind === 'rules',
  },
  {
    id: 'events',
    title: 'Events',
    about: 'Messages an API sends or receives, as its AsyncAPI document declares them: what happened, for whoever is following.',
    holds: (kind) => kind === 'message',
  },
  {
    id: 'control',
    title: 'The mock itself',
    about: 'The only endpoints here that no contract declares. They belong to the harness, not to the system it is running — resetting it, reseeding it, and standing in for whatever has not been built.',
    holds: (kind) => kind === 'control' || kind === 'stub',
  },
];

/** The name a schema is declared under, from a `$ref`. */
const refName = (node) => (typeof node?.$ref === 'string' ? node.$ref.split('/').pop() : null);

/** `programCount:\n  type: integer`, printed the way the file has it. */
const snippet = (name, node, { prose = false } = {}) =>
  asYaml(prose ? { [name]: node } : essential({ [name]: node })).replace(/^\n/, '').trimEnd();

/**
 * One entry of a list, printed as one.
 *
 * An action and a fact are both items in a sequence and both carry their own
 * `id` or `path`. Printed under that name as a key they appear to say it
 * twice, which is not what the file looks like.
 */
const asList = (node) => asYaml([node]).replace(/^\n/, '').trimEnd();

// ── Reading the contracts ───────────────────────────────────────────────────

/**
 * What a step's panel reads off the contract set: the operations it declares
 * and what kind each is, its schemas with their references followed, and where
 * a name in a step's notes is declared.
 */
const contractsReader = (docs) => {
  const openapiDocs = () => docs.filter((doc) => doc.type === 'openapi');

  /** The server prefix an OpenAPI document's paths hang off: its server's, which the build gives it. */
  const prefixOf = (doc) => doc.model.servers[0]?.base ?? '';

  /**
   * Every operation the loaded documents declare, with where it came from.
   *
   * Read off the documents rather than the server's route table: the table
   * registers four extra methods on a read-only projection purely so they can
   * answer 405, and offering those is offering four ways to be told no.
   */
  const operations = () => {
    const found = [];
    for (const doc of openapiDocs()) {
      const prefix = prefixOf(doc);
      for (const [declared, item] of Object.entries(doc.content?.paths ?? {})) {
        for (const [method, operation] of Object.entries(item ?? {})) {
          if (!/^(get|post|put|patch|delete)$/.test(method)) continue;
          found.push({
            method: method.toUpperCase(),
            path: prefix + declared,
            template: declared,
            operation,
            doc,
            domain: doc.domain ?? doc.content?.info?.['x-domain'] ?? 'other',
            summary: operation.summary ?? operation.operationId ?? `${method.toUpperCase()} ${declared}`,
          });
        }
      }
    }
    return found;
  };

  /** The context a document belongs to. */
  const contextOf = (doc) => doc.domain ?? doc.content?.domain ?? doc.content?.info?.['x-domain'];

  /** The framework's procedures, which every state machine has. */
  const FRAMEWORK_PROCEDURES = 'https://contracts.codeforamerica.org/core/domains/platform/platform-state-machine.yaml';

  /**
   * A context's state machine documents, and the framework's, whose procedures
   * every machine inherits: what a step in that context can name.
   */
  const machineDocsOf = (context) => {
    const own = docs.filter((d) => d.type === 'state-machine' && contextOf(d) === context);
    const framework = docs.find((d) => d.url === FRAMEWORK_PROCEDURES);
    return framework ? [...own, framework] : own;
  };

  /**
   * The state machine action an operation is, from the marker the build puts on
   * it: the action's context, the resource its machine governs, and its id. Two
   * machines, or two contexts, can each have a `submit`.
   */
  const actionOf = (operation) => {
    const marker = operation?.['x-relationship'];
    if (marker?.type !== 'state-machine-action') return null;
    for (const doc of docs.filter((d) => d.type === 'state-machine' && contextOf(d) === marker.domain)) {
      const machine = (doc.content?.machines ?? []).find((one) => one.object === marker.resource);
      const action = (machine?.actions ?? []).find((one) => one.id === marker.id);
      if (!action) continue;
      const from = action.transition?.from;
      return {
        id: action.id,
        object: machine.object,
        from: Array.isArray(from) ? from : String(from ?? '').split(',').map((s) => s.trim()),
        to: action.transition?.to,
        // What the move does on the way through, which is how one
        // transition differs from the next. Without these every move in a
        // lifecycle has the same thing said about it.
        steps: action.steps ?? [],
        doc: doc.relativePath,
        declared: action,
        machine,
      };
    }
    return null;
  };

  /**
   * The paths every declared composition owns, including the ones it generates
   * beneath itself — section panels and the per-section review state.
   *
   * Without this they classify as ordinary item routes, and nineteen of them
   * pile into Resources, which is both wrong and the exact overwhelm this page
   * is supposed to avoid.
   */
  const compositionPaths = () => {
    // Keyed by context and path: two contexts can each serve `/applications/{applicationId}/review`.
    const owned = new Map();
    for (const doc of docs.filter((d) => d.type === 'compositions')) {
      const own = (path, entry) => owned.set(`${contextOf(doc)} ${path}`, entry);
      for (const [name, declared] of Object.entries(doc.content?.compositions ?? {})) {
        const base = declared.endpoint?.path;
        if (!base) continue;
        own(base, { name, doc: doc.relativePath });
        // A sectioned composition serves a panel per section and a progress
        // resource alongside it; both hang off the same declared path.
        for (const suffix of ['/{section}', '/{section}/{itemId}']) {
          own(base + suffix, { name, doc: doc.relativePath });
        }
        const progress = base.replace(/\/[^/]+$/, '/review-progress');
        for (const suffix of ['/{section}', '/{section}/{itemId}']) {
          own(progress + suffix, { name, doc: doc.relativePath });
        }
        for (const section of Object.keys(declared.sections ?? {})) {
          own(`${base}/${section}`, { name, doc: doc.relativePath });
        }
      }
    }
    return owned;
  };

  /** The rulesets the loaded documents declare, with their context, and the examples for each. */
  const rulesets = () => {
    // A ruleset's name is a name in its context, so its examples are its context's.
    const examples = new Map();
    for (const doc of docs.filter((d) => d.type === 'rules-examples')) {
      for (const [name, declared] of Object.entries(doc.content?.rulesets ?? {})) {
        examples.set(`${contextOf(doc)}/${name}`, declared.examples ?? []);
      }
    }
    const found = [];
    for (const doc of docs.filter((d) => d.type === 'rules')) {
      const domain = contextOf(doc);
      for (const [name, declared] of Object.entries(doc.content?.rulesets ?? {})) {
        found.push({ name, domain, ruleset: declared, doc: doc.relativePath, examples: examples.get(`${domain}/${name}`) ?? [] });
      }
    }
    return found;
  };

  /**
   * What kind of thing an operation is.
   *
   * The affordance a reader needs differs completely between these, and the
   * contracts are what say which is which — a transition is only a transition
   * because a state machine declares an action whose endpoint this is.
   */
  const classify = (op) => {
    // What the build marked the operation as: an action, or a ruleset's endpoint.
    const marker = op.operation?.['x-relationship'];
    const act = op.method === 'POST' ? actionOf(op.operation) : null;
    if (act) return { kind: 'transition', action: act };
    if (op.method === 'POST' && marker?.type === 'ruleset') {
      return { kind: 'rules', ruleset: rulesets().find((r) => r.domain === marker.domain && r.name === marker.id) ?? null };
    }
    const composed = compositionPaths().get(`${op.domain} ${op.template}`);
    if (composed) return { kind: 'composition', composition: composed };
    if (op.operation.requestBody?.content?.['multipart/form-data']) return { kind: 'upload' };
    if (/\/stream$/.test(op.template)) return { kind: 'stream' };
    if (op.template.includes('{')) return { kind: 'item' };
    return { kind: op.method === 'POST' ? 'create' : 'collection' };
  };

  /** The schema an operation's JSON request body points at, dereferenced. */
  const requestSchema = (op) => {
    const schema = op.operation.requestBody?.content?.['application/json']?.schema;
    return schema ? deref(schema, op.doc) : null;
  };

  /** A relative path, from the document at `from`: dirname, then each segment, with `..` going up. */
  const resolveRelative = (from, relative) => {
    const parts = from.split('/').slice(0, -1);
    for (const segment of relative.split('/')) {
      if (segment === '..') parts.pop();
      else if (segment !== '.' && segment !== '') parts.push(segment);
    }
    return parts.join('/');
  };

  const deref = (node, doc, seen = 0) => {
    if (!node || typeof node !== 'object' || seen > 8) return node;
    if (typeof node.$ref !== 'string') return node;

    const [file, fragment = ''] = node.$ref.split('#');
    // Same document.
    if (file === '') {
      const target = fragment.replace(/^\//, '').split('/').reduce((at, key) => at?.[key], doc.content);
      return deref(target, doc, seen + 1);
    }

    // Another one. A relative reference resolves against the document it is
    // written in — `../../components/parameters.yaml` from
    // domains/intake/ is components/parameters.yaml. One written as a
    // URL names the document with that URL.
    const isUrl = /^[a-z]+:/i.test(file);
    const relative = !isUrl && doc.relativePath ? resolveRelative(doc.relativePath, file) : null;
    const other = docs.find((candidate) => isUrl
      ? candidate.url === file
      : candidate.relativePath && candidate.relativePath === relative);
    if (!other) return node;
    const target = fragment
      ? fragment.replace(/^\//, '').split('/').reduce((at, key) => at?.[key], other.content)
      : other.content;
    return deref(target, other, seen + 1);
  };

  /**
   * Every property on a schema, following allOf, and oneOf and anyOf: a
   * suggestion is one of two kinds, and `status` is a field of both.
   */
  const collectProperties = (schema, doc, out = {}, seen = new Set()) => {
    const resolved = deref(schema, doc);
    if (!resolved || typeof resolved !== 'object' || seen.has(resolved)) return out;
    seen.add(resolved);
    Object.assign(out, resolved.properties ?? {});
    for (const part of [...(resolved.allOf ?? []), ...(resolved.oneOf ?? []), ...(resolved.anyOf ?? [])]) {
      collectProperties(part, doc, out, seen);
    }
    return out;
  };

  /**
   * Every field a schema reaches, with the schema it is declared on and the
   * path to it: its own, then those of the records it holds in a property, a
   * list or a map. A map or list adds nothing to the path, so `incomes.amount`
   * is the amount of any income.
   */
  const fieldsReached = (schema, doc, owner, out = [], seen = new Set(), via = '') => {
    const resolved = deref(schema, doc);
    if (!resolved || typeof resolved !== 'object' || seen.has(resolved)) return out;
    seen.add(resolved);
    // One of several shapes, told apart by a field: a rules fact's `state`
    // says which kind of answer it is.
    for (const part of [resolved, ...(resolved.allOf ?? []).map((one) => deref(one, doc))]) {
      const name = part?.discriminator?.propertyName;
      if (!name || !Array.isArray(part.oneOf)) continue;
      const declared = { discriminator: part.discriminator, oneOf: part.oneOf.map((one) => refName(one) ?? one) };
      out.push({ owner, name, declared, path: via ? `${via}.${name}` : name });
    }
    for (const [name, declared] of Object.entries(collectProperties(resolved, doc))) {
      const path = via ? `${via}.${name}` : name;
      out.push({ owner, name, declared, path });
      const field = deref(declared, doc);
      for (const inner of [field, deref(field?.items, doc), deref(field?.additionalProperties, doc)]) {
        if (inner && typeof inner === 'object' && (inner.properties || inner.allOf || inner.oneOf || inner.anyOf)) {
          const named = [declared, field?.items, field?.additionalProperties].map(refName).find(Boolean);
          fieldsReached(inner, doc, named ?? name, out, seen, path);
        }
      }
    }
    return out;
  };

  /** The schema an operation answers with, dereferenced. */
  const responseSchema = (op) => {
    const answers = op.operation.responses ?? {};
    const ok = answers['200'] ?? answers['201'] ?? answers['202'];
    let schema = ok?.content?.['application/json']?.schema;
    schema = schema ? deref(schema, op.doc) : null;
    // A collection answers with an envelope; the interesting shape is inside.
    const items = schema?.properties?.items;
    return items ? deref(deref(items, op.doc).items, op.doc) : schema;
  };

  /**
   * A schema with its `allOf` parts folded in.
   *
   * Printed as written, the interesting schemas are three lines of `allOf`
   * and a `$ref`, which tells a reader to go and look somewhere else — the
   * thing opening it in place was meant to avoid. Composition is how these
   * documents are written, so the excerpt assembles what the reader would
   * have assembled by hand.
   */
  const flattened = (schema, doc) => {
    if (!schema) return null;
    const folded = (schema.allOf ?? []).length > 0;
    const parts = [schema, ...(schema.allOf ?? [])].map((part) => deref(part, doc));
    const merged = { properties: {} };
    for (const part of parts) {
      for (const [key, value] of Object.entries(part ?? {})) {
        if (key === 'allOf') continue;
        if (key === 'properties') Object.assign(merged.properties, value);
        else if (key === 'required') merged.required = [...(merged.required ?? []), ...value];
        else merged[key] = value;
      }
    }
    if (Object.keys(merged.properties).length === 0) delete merged.properties;
    return { schema: merged, folded };
  };

  /**
   * What a given status answers with, named and located.
   *
   * A success is declared inline and lives in this document. A failure is a
   * `$ref` to the shared responses in core's base contracts, which every
   * operation in every domain shares — so the response object has to be followed before
   * there is a schema to name, and the file it is named in is not this one.
   * Without that, the page showed a shape for the happy path and nothing at
   * all for the four declared ways to fail.
   */
  const responseShape = (operation, status) => {
    const declared = operation.operation.responses?.[String(status)]
      ?? operation.operation.responses?.default;
    if (!declared) return null;

    const where = typeof declared.$ref === 'string'
      ? (declared.$ref.split('#')[0] || operation.doc.relativePath)
      : operation.doc.relativePath;
    const named = typeof declared.$ref === 'string' ? declared.$ref.split('/').pop() : null;

    const response = deref(declared, operation.doc);
    const schema = response?.content?.['application/json']?.schema;
    if (!schema) return null;

    const inline = typeof schema.$ref === 'string' ? schema.$ref.split('/').pop() : null;
    const name = inline ?? named;
    if (!name) return null;

    return {
      name,
      path: fileNamed(where, operation.doc),
      node: flattened(deref(schema, operation.doc), operation.doc),
    };
  };

  /** A `$ref`'s file, as the set keys it: relative paths are written from a document. */
  const fileNamed = (where, from) => {
    if (!where || !where.startsWith('.')) return where || from.relativePath;
    const tail = where.replace(/^(\.\.\/)+/, '');
    return docs.find((doc) => doc.relativePath?.endsWith(tail))?.relativePath ?? from.relativePath;
  };

  /**
   * Where a name in the notes is declared, and what it says there.
   *
   * The notes are full of things a reader might want to look at — a field, an
   * extension, a policy id, a procedure, a status code — and naming one in
   * backticks and then leaving it inert asks a question the page could have
   * answered. Only schema names used to resolve, which meant the two names
   * with an excerpt already open above them were linked and nothing else was.
   *
   * Order matters: a token is looked for in this operation first, because the
   * same word can be a query parameter here and a column somewhere else, and
   * the one a reader means is the one on the screen in front of them.
   */
  const locate = (token, op) => {
    const doc = op.doc;
    const here = doc?.relativePath;

    // A parameter this operation declares. The shared ones live in a base
    // components file, which is the more interesting answer: `limit` is
    // declared once for every list endpoint in every domain.
    for (const parameter of op.operation?.parameters ?? []) {
      const resolved = deref(parameter, doc);
      if (resolved?.name !== token) continue;
      const from = typeof parameter.$ref === 'string' ? parameter.$ref.split('#')[0] : null;
      return { path: fileNamed(from, doc), yaml: snippet(token, resolved) };
    }

    // A field of what this operation takes or gives back — including the page
    // envelope, whose `items`/`total`/`limit` are a declared shape rather than
    // a convention the mock settled on.
    const answers = op.operation?.responses ?? {};
    const envelope = deref((answers['200'] ?? answers['201'] ?? answers['202'])
      ?.content?.['application/json']?.schema, doc);
    // The body that is not JSON counts as a source too: `file` is declared in
    // a multipart schema, which `requestSchema` does not look at.
    const multipart = op.operation?.requestBody?.content?.['multipart/form-data']?.schema;
    if (token === 'multipart/form-data' && multipart) {
      return { path: here, yaml: snippet(token, deref(multipart, doc)) };
    }
    const sources = op.operation
      ? [envelope, responseSchema(op), requestSchema(op), multipart && deref(multipart, doc)].filter(Boolean)
      : [];
    const asProperty = (name, declared) => {
      // Printed as authored: a property that is nothing but a `$ref` says
      // nothing, so that one is followed, and one carrying its own keywords
      // is left alone — the keywords are why it was named.
      const only = Object.keys(declared).length === 1 && declared.$ref;
      return { path: here, yaml: snippet(name, only ? deref(declared, doc) : declared) };
    };
    for (const schema of sources) {
      for (const [name, declared] of Object.entries(collectProperties(schema, doc))) {
        // By name, or by the expression it declares: the notes quote
        // `object.programsAppliedFor.size()` on its own, and the thing a reader
        // wants when they read that is the field it was written on.
        if (name === token || deref(declared, doc)?.['x-derived'] === token) {
          return asProperty(name, declared);
        }
      }
    }

    // Things declared under an id of their own, looked for before the guard
    // below: `snap_standard` is a value of the `slaTypeCode` enum *and* the
    // name of an SLA document, and the SLA is what a reader wants.
    for (const candidate of docs.filter((d) => d.type === 'sla-types')) {
      const sla = (candidate.content?.slaTypes ?? []).find((one) => one.id === token);
      if (sla) return { path: candidate.relativePath, yaml: asList(essential(sla)) };
    }
    for (const candidate of docs.filter((d) => d.type === 'registry')) {
      const entry = candidate.content?.entries?.[token];
      if (entry) return { path: candidate.relativePath, yaml: snippet(token, entry, { prose: true }) };
    }

    // A value one of those fields may hold is not a reference to anything, and
    // looking further finds coincidences: `phone` is a channel here and a
    // contact detail two schemas over. Stop rather than point at the wrong one.
    for (const schema of sources) {
      for (const declared of Object.values(collectProperties(schema, doc))) {
        const resolved = deref(declared, doc);
        const values = resolved?.enum ?? deref(resolved?.items, doc)?.enum;
        if (Array.isArray(values) && values.includes(token)) return null;
      }
    }

    // A field of a record held inside the response: a composition answers with
    // its members and incomes, and `memberId` is the income's. Named alone, by
    // its path (`links.proofOfIncomeDocument`), or by a patch's pointer to it
    // (`/incomes/{incomeId}/amount`, whose `{incomeId}` is any income).
    if (op.operation) {
      const reached = [responseSchema(op), requestSchema(op)].filter(Boolean)
        .flatMap((schema) => fieldsReached(schema, doc, null));
      const wanted = token.startsWith('/')
        ? token.split('/').filter((part) => part && !/^\{.*\}$/.test(part)).join('.')
        : token;
      const nested = reached.find((hit) => hit.name === wanted || hit.path === wanted);
      if (nested) return asProperty(nested.owner ? `${nested.owner}.${nested.name}` : nested.path, nested.declared);
      // A group of answers named by what comes before the dot: `risks` is every
      // `risks.*` a ruleset gives back.
      const group = reached.filter((hit) => hit.name.startsWith(`${token}.`));
      if (group.length > 0) {
        return { path: here, yaml: snippet(token, group.map((hit) => hit.name.slice(token.length + 1)), { prose: true }) };
      }
    }

    // An extension keyword: on the operation, or on one of its fields.
    if (token.startsWith('x-')) {
      if (op.operation?.[token]) return { path: here, yaml: snippet(token, op.operation[token]) };
      for (const schema of sources) {
        for (const [name, declared] of Object.entries(collectProperties(schema, doc))) {
          const carrying = declared[token] ?? deref(declared, doc)?.[token];
          if (carrying === undefined) continue;
          return { path: here, yaml: snippet(name, { [token]: carrying }) };
        }
      }
    }

    // A declared status, which is a `$ref` to the shared response for every
    // way of failing. Its description is the whole of what it says.
    if (/^\d{3}$/.test(token) && op.operation?.responses?.[token]) {
      return { path: here, yaml: snippet(token, op.operation.responses[token], { prose: true }) };
    }

    // A header one of this operation's responses declares, matched the way
    // HTTP matches header names.
    for (const response of Object.values(op.operation?.responses ?? {})) {
      for (const [name, header] of Object.entries(deref(response, doc)?.headers ?? {})) {
        if (name.toLowerCase() !== token.toLowerCase()) continue;
        return { path: here, yaml: snippet(name, deref(header, doc), { prose: true }) };
      }
    }

    // The move this operation is, in the document that declares it: the action
    // by name, the states it joins, or whichever of its steps mentions the
    // token — which is how `intake.application.review_reminder` leads to the `timerId` it
    // was assembled from rather than to nothing at all.
    if (op.action) {
      const { declared, doc: at } = op.action;
      if (token === declared.id || token.includes('→')) {
        return { path: at, yaml: asList(essential({ ...declared, steps: undefined })) };
      }
      // Against the declaration rather than the prose around it: every one
      // of these steps carries a sentence explaining itself, and matching
      // inside those turns a number quoted in a note into a false lead.
      for (const step of declared.steps ?? []) {
        const bare = essential(step);
        // Or as the notes write a `set`: `set: openedAt = $now`.
        const written = bare.set ? `set: ${bare.set.field} = ${bare.set.value}` : null;
        if (written === token || JSON.stringify(bare).includes(token)) return { path: at, yaml: asList(bare) };
      }
    }

    // The rest a step or a note can name is this operation's context's, or
    // inherited from a document its state machines extend: another context's
    // procedure, composition or ruleset of the same name is never the one meant.
    const machineDocs = machineDocsOf(op.domain);
    const ownRulesets = rulesets().filter((r) => r.domain === op.domain);

    // A composition, reached from one of its own parts: the path it serves, or
    // a flag on the endpoint it declares.
    for (const candidate of docs.filter((d) => d.type === 'compositions' && contextOf(d) === op.domain)) {
      for (const [name, declared] of Object.entries(candidate.content?.compositions ?? {})) {
        const endpoint = declared.endpoint ?? {};
        // A field it selects, as written (`interviewDate as asOf`) or by its
        // alias (`asOf`).
        const selects = (declared.fields ?? []).some((field) => field === token || field.endsWith(` as ${token}`));
        const mine = token === name
          || (typeof endpoint.path === 'string' && endpoint.path.endsWith(token))
          || endpoint[token] !== undefined
          || declared.include?.[token] !== undefined
          || selects;
        if (!mine) continue;
        let node = essential(declared);
        if (selects) node = { resource: declared.resource, fields: declared.fields };
        if (endpoint[token] !== undefined) node = { endpoint };
        if (declared.include?.[token] !== undefined) node = { include: { [token]: declared.include[token] } };
        return { path: candidate.relativePath, yaml: snippet(name, node) };
      }
    }

    // A file, named the way the set names a family of them. There is nothing
    // to excerpt — the answer is which files those are.
    if (token.includes('*')) {
      const pattern = new RegExp(`${token.split('*').map((part) =>
        part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      const matched = docs.filter((candidate) => pattern.test(candidate.relativePath ?? ''));
      if (matched.length > 0) return { paths: matched.map((candidate) => candidate.relativePath) };
    }

    // A fact in the ruleset this operation evaluates. The notes quote one as
    // `path = expression`; what is wanted is the declaration behind it.
    const factPath = token.split(' = ')[0];
    for (const fact of op.ruleset?.ruleset?.facts ?? []) {
      if (fact.path !== factPath) continue;
      return { path: op.ruleset.doc, yaml: asList(essential(fact)) };
    }
    for (const [name, declared] of Object.entries(op.ruleset?.ruleset?.inputs?.policy?.properties ?? {})) {
      if (name !== token) continue;
      return { path: op.ruleset.doc, yaml: snippet(name, declared, { prose: true }) };
    }

    // A procedure, by its id: what an action's `call: suggestFlags` runs. An
    // action's machine's own come first, then its document's, then those it
    // inherits, as a call resolves them.
    const ownMachine = op.action?.machine;
    if (ownMachine) {
      const procedure = (ownMachine.procedures ?? []).find((one) => one.id === token);
      if (procedure) return { path: op.action.doc, yaml: asList(essential(procedure)) };
    }
    for (const candidate of machineDocs) {
      const procedures = [
        ...(candidate.content?.procedures ?? []),
        ...(candidate.content?.machines ?? []).flatMap((machine) => machine.procedures ?? []),
      ];
      const procedure = procedures.find((one) => one.id === token);
      if (procedure) return { path: candidate.relativePath, yaml: asList(essential(procedure)) };
    }

    // An action, by its id, from a step that isn't that action: the scheduler's
    // stand-in names the `submit` that asks for a timer.
    for (const candidate of machineDocs) {
      for (const machine of candidate.content?.machines ?? []) {
        const action = (machine.actions ?? []).find((one) => one.id === token);
        if (action) return { path: candidate.relativePath, yaml: asList(essential({ ...action, steps: undefined })) };
      }
    }

    // An event, by its type: the channel an AsyncAPI document declares for it.
    for (const candidate of docs.filter((d) => d.type === 'asyncapi')) {
      const channel = candidate.content?.channels?.[token];
      if (!channel) continue;
      const messages = Object.values(channel.messages ?? {}).map((message) => deref(message, candidate));
      return {
        path: candidate.relativePath,
        yaml: snippet(token, { messages: messages.map(({ name, summary }) => ({ name, summary })) }, { prose: true }),
      };
    }

    // A reaction, by the event it reacts to: `on: intake.application_income.updated`.
    for (const candidate of machineDocs) {
      for (const machine of candidate.content?.machines ?? []) {
        const reaction = (machine.on ?? []).find((one) => one.type === token);
        if (reaction) return { path: candidate.relativePath, yaml: snippet(`${machine.object} on`, [essential(reaction)]) };
      }
    }

    // A ruleset, by its name: what it takes and what it gives back. Its facts
    // are found one at a time below.
    for (const { name, ruleset, doc: at } of ownRulesets) {
      if (name !== token) continue;
      return {
        path: at,
        yaml: snippet(name, { inputs: Object.keys(ruleset.inputs ?? {}), outputs: Object.keys(ruleset.outputs ?? {}) }),
      };
    }

    // A fact in any ruleset, by its path, for an operation that isn't a rules
    // endpoint itself: a state machine evaluates one and acts on what it says.
    if (!op.ruleset) {
      for (const { ruleset, doc: at } of ownRulesets) {
        const fact = (ruleset.facts ?? []).find((one) => one.path === factPath);
        if (fact) return { path: at, yaml: asList(essential(fact)) };
      }
    }

    // An operation anywhere in the set, by its operationId: the notes name the
    // record's own operation a composition's patch runs through.
    const called = operations().find((one) => one.operation?.operationId === token);
    if (called) {
      const { summary, description } = called.operation;
      const said = Object.fromEntries(Object.entries({ operationId: token, summary, description })
        .filter(([, value]) => value !== undefined));
      return {
        path: called.doc.relativePath,
        yaml: snippet(called.template, { [called.method.toLowerCase()]: said }, { prose: true }),
      };
    }

    // A schema anywhere in the set.
    for (const candidate of docs) {
      const schema = candidate.content?.components?.schemas?.[token];
      if (!schema) continue;
      const node = flattened(schema, candidate);
      const body = asYaml(essential({ [token]: node.schema })).replace(/^\n/, '');
      return {
        path: candidate.relativePath,
        yaml: node.folded ? `# allOf folded in, for reading\n${body}` : body,
      };
    }

    // A field of something else this document declares. A composition names
    // fields of the record it projects, and those are not on the shape the
    // composition answers with — they are on the resource it reads them off.
    for (const [name, schema] of Object.entries(doc?.content?.components?.schemas ?? {})) {
      const declared = collectProperties(schema, doc)[token];
      if (!declared) continue;
      return { path: here, yaml: `# ${name}\n${snippet(token, declared)}` };
    }

    // Something a state machine declares under an id of its own: a guard — the
    // condition a refusal names — a procedure it calls, or a timer it asks for.
    // An action's own machine is looked at first; then its context's, and what
    // they inherit. A machine's own come before the file's, which every machine
    // in it shares.
    const machines = op.action?.machine
      ? [{ content: { machines: [op.action.machine] }, relativePath: op.action.doc }, ...machineDocs]
      : machineDocs;
    for (const candidate of machines) {
      for (const holder of [...(candidate.content?.machines ?? []), candidate.content ?? {}]) {
        for (const list of ['guards', 'procedures', 'timers']) {
          const declared = (holder[list] ?? []).find((one) => one.id === token);
          if (declared) return { path: candidate.relativePath, yaml: asList(essential(declared)) };
        }
      }
    }

    // An event type, as a channel — generated beside the API that emits it, or written by hand.
    for (const candidate of docs) {
      const channel = candidate.content?.channels?.[token];
      if (channel) {
        return { path: candidate.relativePath, yaml: snippet(token, channel, { prose: true }) };
      }
    }

    // An annotation, keyed by the object and field it is about, in this context.
    for (const candidate of docs.filter((d) => d.type === 'annotations' && contextOf(d) === op.domain)) {
      const declared = candidate.content?.schema?.[token]
        ?? candidate.content?.facts?.[token]
        ?? candidate.content?.operations?.[token];
      if (declared) {
        return { path: candidate.relativePath, yaml: snippet(token, declared, { prose: true }) };
      }
    }

    // A field with the value it holds, as the notes write one: `paidInCash:
    // true` is about the field, so it's looked up by its name.
    const pair = /^([\w.$-]+): \S/.exec(token);
    if (pair) return locate(pair[1], op);

    return null;
  };

  return { operations, classify, deref, flattened, responseShape, locate };
};

// The servers away from this machine a run was allowed to change, asked once
// each: once on the page, whichever walkthrough asked.
const allowedAway = new Set();

/**
 * Whether a run may go on: asked once, before a scenario sends calls to a
 * server chosen in the control panel that isn't this machine, since each
 * step creates and changes what's there.
 */
const mayRun = (docs) => {
  const away = awayFrom(docs);
  if (!away || allowedAway.has(away)) return true;
  const ok = confirm(`This scenario's calls will go to ${away}, as the control panel says, and create and change records there. Run it?`);
  if (ok) allowedAway.add(away);
  return ok;
};

// ── Picking a scenario ──────────────────────────────────────────────────────

/**
 * A button that starts a walkthrough over, kept from being pressed again while it does.
 *
 * @param {() => Promise<void>} startOver
 * @param {string} title - What starting over does, shown on hover
 */
export function startOverButton(startOver, title) {
  const over = Object.assign(el('button', 'Start over', 'start-over'), { type: 'button', title });
  over.onclick = async () => { over.disabled = true; await startOver(); over.disabled = false; };
  return over;
}

/**
 * The choice of scenario, with a button that starts the one showing over: a
 * scenario is grouped with the others of its context, which it declares in
 * info.x-domain; one that declares none stands on its own, first. Within a
 * group, by file name without its extension, so `transcription` comes before
 * `transcription-chat`.
 *
 * @param {object[]} docs - every document in the set
 * @param {object} options
 * @param {string} [options.current] - the relativePath of the scenario showing
 * @param {(relativePath: string) => Promise<void>} options.pick - show another scenario
 * @param {() => Promise<void>} options.startOver - show the one showing again, on a fresh mock with the sample data
 * @returns {HTMLElement}
 */
export function scenarioPicker(docs, { current, pick, startOver }) {
  const field = el('label', '', 'tour-picker');
  field.append(el('span', 'Scenario'));
  const picker = el('select');
  const stem = (doc) => fileNameOf(doc.relativePath).replace(/\.arazzo\.ya?ml$/, '');
  const optionOf = (doc) => {
    const option = el('option', doc.content.info?.title ?? doc.relativePath);
    option.value = doc.relativePath;
    return option;
  };
  const groups = new Map();
  for (const doc of scenarios(docs)) {
    const domain = doc.content.info?.['x-domain'];
    if (!domain) { picker.append(optionOf(doc)); continue; }
    if (!groups.has(domain)) groups.set(domain, []);
    groups.get(domain).push(doc);
  }
  for (const [domain, inDomain] of groups) {
    const group = el('optgroup');
    group.label = domain.replace(/(^|-)(.)/g, (_, dash, c) => `${dash ? ' ' : ''}${c.toUpperCase()}`);
    group.append(...inDomain.sort((a, b) => stem(a).localeCompare(stem(b))).map(optionOf));
    picker.append(group);
  }
  picker.value = current ?? '';
  picker.onchange = () => pick(picker.value);
  const over = startOverButton(startOver, 'Start the scenario again on a fresh mock with the sample data');
  field.append(picker);
  const wrap = el('div', '', 'tour-choice');
  wrap.append(field, over);
  return wrap;
}

// ── The walkthrough ─────────────────────────────────────────────────────────

/**
 * What a walkthrough's steps are sent with: each step's request logged for
 * Activity, but not the runner reading the events it waits for.
 *
 * @param {(request: Request) => Promise<Response>} send - To the mock
 * @param {object} where - The page's Activity log (activity.js)
 */
export function stepFetch(send, where) {
  return loggedFetch(send, where, {
    logs: (request) => !(request.method === 'GET' && /\/platform\/events(\/|\?|$)/.test(new URL(request.url).pathname)),
    logged: () => mockChanged(),
  });
}

/**
 * Show one Arazzo scenario's walkthrough: its steps listed in `list`, and its
 * opening, the step in view, or the whole run in `stage`. Each mount keeps its
 * own run, so two can be on one page.
 *
 * @param {{ relativePath: string, content: object }} doc - the scenario, as core loaded it
 * @param {object} options
 * @param {HTMLElement} options.list - where the steps are listed
 * @param {HTMLElement} options.stage - where the step in view, or the whole run, is shown
 * @param {object[]} options.docs - every document in the set: the operations, schemas and other Arazzo documents a step names
 * @param {(request: Request) => Promise<Response>} options.fetch - what each step's request is sent with
 * @param {() => Map<string, object>} options.operations - every operation a step can call, by operationId: the contracts' and the mock's own
 * @param {() => Promise<void>} options.restart - a fresh mock with the sample data, which a failed step is tried again on
 * @param {object} [options.links] - where a step links to
 * @param {Object<string, string>} [options.links.sources] - where each contract file is browsable, by its path in the set
 * @param {{ href: string, pages: string[] }} [options.links.apiReference] - the API reference's folder, and the domains it has a page for
 * @param {() => Node|Node[]} [options.header] - what goes at the top of the list, above the steps, each time it's drawn
 * @param {string[]} [options.workflows] - the workflows to walk, by workflowId; all of them when not given
 * @param {Object<string, Function>} [options.actors] - for startScenario: a step whose first actor has a function here is answered by it, not sent
 * @param {(onward: boolean) => void} [options.onRun] - told as a run sets off: on through a workflow or more (`onward`), or to the one step a reader runs
 * @param {(result: object, run: { resolve: Function }) => void} [options.onStep] - told each step's result as it
 *   finishes, with the run, to resolve a value's runtime expressions from what its steps produced
 * @returns {{ reset: () => void, close: () => void }} reset forgets the run, as a new mock does, and draws the walkthrough again; close stops the run
 */
export function mountTour(doc, { list, stage, docs, fetch, operations: scenarioOperations, restart, links = {}, header, workflows: chosen, actors, onRun, onStep }) {
  const sources = links.sources ?? {};
  const { operations, classify, deref, flattened, responseShape, locate } = contractsReader(docs);
  list.classList.add('tour-list');
  stage.classList.add('tour-stage');

  // Which step of the scenario is showing, and what its last run answered, by
  // workflow and step.
  let tourStep = null;
  let waitingAt = null;           // the step someone else plays that the run is waiting on, by workflow/step
  let runningOn = false;          // a run through a workflow or more under way, which waits for each such step itself
  let tourRunner = null;          // the run in progress, a step at a time on this server
  const tourResults = new Map();  // workflow/step → what it answered
  let tourWhole = false;          // the whole tour on one page, rather than a step at a time
  // A scenario whose workflows say which branch they're on (`x-branch`) is
  // walked one branch at a time: the main path, or the other situations.
  let tourBranch = 'main';
  let tourScope = null;           // the workflows the run covers, when it started partway in
  let tourLast = null;            // the last step this run ran, by workflow/step
  let branchClosed = false;       // the branch being walked, closed in the list down the side

  /** The workflows on a branch, or of a scenario without branches, limited to those asked for. */
  const workflowsOn = (doc, branch) => {
    const all = isBranched(doc)
      ? (doc.content.workflows ?? []).filter((workflow) => workflow['x-branch'] === branch)
      : tourWorkflows(doc);
    return chosen ? all.filter((workflow) => chosen.includes(workflow.workflowId)) : all;
  };
  const workflowsOf = (doc) => workflowsOn(doc, tourBranch);

  const scenarioSteps = (doc) => workflowsOf(doc).flatMap((workflow) =>
    (workflow.steps ?? []).map((step) => ({ workflow, step, key: `${workflow.workflowId}/${step.stepId}` })));

  /**
   * The workflow a step runs, and the document it's in: the scenario's own, by
   * its id, or another Arazzo document's, by `$sourceDescriptions.<name>.<id>`.
   */
  const workflowFor = (doc, id) => {
    const named = /^\$sourceDescriptions\.([^.]+)\.(.+)$/.exec(String(id));
    const source = named && (doc.content.sourceDescriptions ?? []).find((candidate) => candidate.name === named[1]);
    const home = named ? arazzoDocs(docs).find((other) => source && fileNameOf(other.relativePath) === fileNameOf(source.url)) : doc;
    const workflow = (home?.content.workflows ?? []).find((candidate) => candidate.workflowId === (named ? named[2] : id));
    return workflow ? { workflow, doc: home } : { workflow: null, doc };
  };

  /**
   * Where an operation is on the API reference: its domain's page, at the
   * operation, since a domain's page has all of its APIs. The anchor is named after
   * the method and declared path, the way api-reference.js names them. Null when
   * the explorer built no page for that domain.
   */
  const apiReferenceHref = (op) => {
    const slug = op.domain;
    const { href, pages = [] } = links.apiReference ?? {};
    if (!href || !pages.includes(slug)) return null;
    const anchor = `op-${op.method.toLowerCase()}-${op.template.replace(/\//g, '-').replace(/[{}]/g, '').replace(/--+/g, '-').replace(/^-|-$/g, '')}`;
    return `${href}${slug}.html#${anchor}`;
  };

  /** The page's own reading of the operation a step calls, for its group, schemas and links. */
  const operationFor = (step) => {
    const ref = scenarioOperations().get(String(step.operationId).replace(/^\$sourceDescriptions\.[^.]+\./, ''));
    if (!ref) return { ref: null, op: null };
    const op = operations().find((candidate) => candidate.method === ref.method && candidate.path === ref.path);
    return { ref, op: op ? { ...op, ...classify(op) } : null };
  };

  /**
   * A scenario's introduction, from its description: the first paragraph, and
   * the bullets after it — what the tour demonstrates.
   */
  const introOf = (doc) => {
    const panelParts = [];
    const { title, points } = describe({ description: doc.content.info?.description, stepId: '' });
    if (title) panelParts.push(el('p', title, 'note'));
    const everyone = actorLine(doc, [...actorsOf(doc).keys()], { label: "Who's involved", join: '' });
    if (everyone) panelParts.push(everyone);
    if (points.length > 0) {
      // Read as part of the introduction, so set like the sentence above them.
      const list = noticeList(points, null);
      list.className = 'note';
      panelParts.push(list);
    }
    return panelParts;
  };

  /**
   * A section's introduction, from its workflow's description: what happens in
   * it, as a sentence or bullets. Standard Arazzo, like a step's description.
   */
  const sectionIntroOf = (workflow) => {
    const text = String(workflow.description ?? '').trim();
    if (!text) return [];
    const points = text.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('- ')).map((line) => line.slice(2));
    if (points.length === 0) return [el('p', text.replace(/\s+/g, ' '), 'note')];
    const list = noticeList(points, null);
    list.className = 'note';
    return [list];
  };

  /** The run of the tour on this server, started at its first step. */
  const runnerFor = (doc) => {
    if (!tourRunner) {
      // A branched scenario runs one branch's workflows, from where the run
      // started; another runs the workflows asked for, or every workflow no
      // step runs.
      const workflows = isBranched(doc) ? (tourScope ?? workflowsOf(doc).map((workflow) => workflow.workflowId)) : chosen;
      tourRunner = startScenario(doc, { fetch, operations: scenarioOperations(), documents: arazzoDocs(docs), workflows, actors });
      tourLast = null;
    }
    return tourRunner;
  };

  /**
   * Start the run again at a workflow, on the same server: first running,
   * without stopping, whatever it depends on, then waiting at its first step.
   */
  const restartAt = async (doc, workflow, say) => {
    tourRunner?.close();
    tourRunner = null;
    const ids = workflowsOf(doc).map((other) => other.workflowId);
    tourScope = ids.slice(ids.indexOf(workflow.workflowId));
    const before = runOrder(doc, tourScope);
    const needed = before.slice(0, before.indexOf(workflow)).filter((other) => (other.steps ?? []).length > 0);
    const last = needed.at(-1);
    if (last) await runOn(doc, { workflowId: last.workflowId, stepId: last.steps.at(-1).stepId }, say);
    else runnerFor(doc);
  };

  /**
   * Make sure running on reaches a step from within its own workflow. A run
   * that stopped (on a switch of branch), or that is in another workflow,
   * would get there through the workflows before it — other situations, say —
   * so it starts again at this one.
   */
  const runTo = async (doc, index, say) => {
    const entries = scenarioSteps(doc);
    const { workflow } = entries[index];
    const start = entries.findIndex((entry) => entry.workflow === workflow);
    const last = tourLast ? entries.findIndex((entry) => entry.key === tourLast) : -1;
    const onTheWay = tourRunner && (last === -1 ? tourScope?.[0] === workflow.workflowId : last >= start - 1 && last < index);
    if (!onTheWay) await restartAt(doc, workflow, say);
    await runOn(doc, { workflowId: workflow.workflowId, stepId: entries[index].step.stepId }, say);
  };

  /**
   * Go to a workflow, on either branch. One that has run, or that the run is
   * about to reach, is just shown. Otherwise the run starts again from it, so a
   * reader can go straight to any workflow.
   */
  const goToWorkflow = async (doc, workflow, say) => {
    branchClosed = false;
    const branch = workflow['x-branch'] ?? tourBranch;
    if (branch !== tourBranch) {
      tourRunner?.close();
      tourRunner = null;
      tourScope = null;
      tourBranch = branch;
    }
    tourWhole = false;
    const entries = scenarioSteps(doc);
    const first = entries.findIndex((entry) => entry.workflow === workflow);
    const ready = tourResults.has(entries[first].key)
      || (first === 0 ? !tourRunner : tourRunner && tourLast === entries[first - 1].key);
    if (!ready) await restartAt(doc, workflow, say);
    tourStep = first;
    renderList();
    await renderStage();
  };

  /** Forget a tour's run, as a new server does. */
  const resetTour = () => {
    // Stop listening for the old run's events.
    tourRunner?.close();
    tourRunner = null;
    tourResults.clear();
    tourStep = null;
    tourWhole = false;
    tourScope = null;
    tourLast = null;
    branchClosed = false;
  };

  /** Run on, through the given step or to the end, remembering each answer. */
  const runOn = async (doc, until, say) => {
    if (!mayRun(docs)) return 0;
    const runner = runnerFor(doc);
    const entries = scenarioSteps(doc);
    let count = 0;
    let result;
    while ((result = await runner.next())) {
      count += 1;
      tourResults.set(`${result.workflowId}/${result.stepId}`, result);
      onStep?.(result, runner);
      tourLast = `${result.workflowId}/${result.stepId}`;
      const at = entries.findIndex((entry) => entry.key === `${result.workflowId}/${result.stepId}`);
      say?.(`Running… ${at + 2 > entries.length ? entries.length : at + 2} of ${entries.length}`);
      if (until && result.workflowId === until.workflowId && result.stepId === until.stepId) break;
      // A step that failed stops the run rather than carrying on into the ones
      // that needed it. One may be meant to be refused — its checks say so.
      if (!result.passed) break;
    }
    return count;
  };

  /** Run whatever is left of a tour, and lay the whole of it out as one page. */
  const runWholeTour = async (doc, say) => {
    onRun?.(true);
    runningOn = true;
    try { await runOn(doc, null, say); } finally { runningOn = false; }
    tourWhole = true;
    tourStep = null;
  };

  /**
   * A branch's name in the list: the one being walked opens and closes; the
   * other is walked, from its first workflow.
   */
  const goToBranch = async (doc, branch) => {
    if (branch === tourBranch) {
      branchClosed = !branchClosed;
      renderList();
      return;
    }
    await goToWorkflow(doc, workflowsOn(doc, branch)[0]);
  };

  /**
   * Run the whole of one branch — or of a scenario without branches — from
   * wherever the reader is. A run that started partway into it would leave out
   * the workflows before, so that one starts again from the first, on the same
   * server.
   */
  const runBranch = async (doc, branch, say) => {
    branchClosed = false;
    if (branch !== tourBranch) {
      tourRunner?.close();
      tourRunner = null;
      tourScope = null;
      tourBranch = branch;
    }
    const skipped = tourScope && scenarioSteps(doc)
      .some((entry) => !tourScope.includes(entry.workflow.workflowId) && !tourResults.has(entry.key));
    if (skipped) {
      tourRunner?.close();
      tourRunner = null;
      tourScope = null;
    }
    await runWholeTour(doc, say);
  };

  /**
   * Run one workflow's steps at once — first going to its start, which runs what
   * it depends on — and show it on the whole page, in place.
   */
  const runWorkflow = async (doc, workflow, say) => {
    onRun?.(true);
    runningOn = true;
    try {
      const steps = workflow.steps ?? [];
      const done = steps.every((step) => tourResults.has(`${workflow.workflowId}/${step.stepId}`));
      if (!done) {
        await goToWorkflow(doc, workflow, say);
        const entries = scenarioSteps(doc);
        const unrun = entries.findIndex((entry) => entry.workflow === workflow && !tourResults.has(entry.key));
        const end = entries.findLastIndex((entry) => entry.workflow === workflow);
        await runTo(doc, unrun, say);
        if (end > unrun) await runOn(doc, { workflowId: workflow.workflowId, stepId: entries[end].step.stepId }, say);
      }
    } finally { runningOn = false; }
    tourWhole = true;
    tourStep = scenarioSteps(doc).findIndex((entry) => entry.workflow === workflow);
    renderList();
    await renderStage();
    stage.querySelector(`#tour-section-${CSS.escape(workflow.workflowId)}`)?.scrollIntoView({ block: 'start' });
  };

  /**
   * A tour down the side, the same for every scenario. A branched scenario
   * lists its branches, each opening and closing by its name, one open at a
   * time; another is one list. Each list starts with a button that runs all of
   * it, then names every workflow from the start, with its steps counted and a
   * button that runs just that one, and lists the steps of each workflow that
   * has run or that the walk is in. Any workflow can be gone to.
   */
  const renderTourNav = (nav, doc) => {
    const entries = scenarioSteps(doc);
    const list = el('ol', '', 'ops steps');
    const branched = isBranched(doc);
    const ops = scenarioOperations();
    // Before the walk starts, the workflow Start begins with is picked here.
    const starting = tourStep === null && !tourWhole ? startingWorkflow(doc) : null;

    // A workflow's name goes to where its description is: its first step, or
    // its heading when the whole walk is on one page.
    const workflowItem = (workflow) => {
      const section = el('li', '', 'section');
      if (workflow === starting) section.classList.add('here');
      const go = el('button', sectionOf(workflow), 'section-link');
      go.append(el('span', `  ${(workflow.steps ?? []).length}`, 'count'));
      go.onclick = async () => {
        const first = entries.findIndex((entry) => entry.workflow === workflow);
        if (tourWhole && first !== -1 && tourResults.has(entries[first].key)) {
          tourStep = first;
          renderList();
          stage.querySelector(`#tour-section-${CSS.escape(workflow.workflowId)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        go.disabled = true;
        await goToWorkflow(doc, workflow, (saying) => { go.textContent = saying; });
      };
      // Its steps, all at once, rather than pressing through them.
      const steps = workflow.steps ?? [];
      const done = (workflow['x-branch'] ?? tourBranch) === tourBranch
        && steps.every((step) => tourResults.has(`${workflow.workflowId}/${step.stepId}`));
      // Once it has run, there's nothing left for this to do.
      if (done) {
        section.append(go);
        return section;
      }
      const run = el('button', 'Run', 'workflow-run');
      run.title = `Run this workflow's ${steps.length} steps at once`;
      run.onclick = async () => {
        run.disabled = true;
        await runWorkflow(doc, workflow, (saying) => { run.textContent = saying.replace(/^Running… /, ''); });
      };
      section.append(go, run);
      return section;
    };
    // The step the run comes to next, when it's partway through.
    const next = tourLast ? entries.findIndex((entry) => entry.key === tourLast) + 1 : -1;
    const isOpen = (workflow) => entries.some((entry, index) => entry.workflow === workflow
      && (tourResults.has(entry.key) || index === tourStep || (next > 0 && index === next)));

    const open = branchClosed ? null : tourBranch;
    if (branched) list.append(el('li', 'Branches', 'caption'));
    for (const branch of branched ? ['main', 'other'] : [tourBranch]) {
      if (branched) {
        const heading = el('li', '', 'branch');
        const steps = workflowsOn(doc, branch).reduce((sum, workflow) => sum + (workflow.steps ?? []).length, 0);
        const toggle = el('button', `${branch === open ? '▾' : '▸'} ${BRANCH_NAMES[branch]}`, 'branch-toggle');
        toggle.append(el('span', `  ${steps}`, 'count'));
        toggle.setAttribute('aria-expanded', String(branch === open));
        toggle.onclick = () => goToBranch(doc, branch);
        heading.append(toggle);
        list.append(heading);
        if (branch !== open) continue;
      }
      // How the run has gone so far: the step it failed at, or how many of the
      // steps have passed.
      const ran = branch === tourBranch ? entries.filter((entry) => tourResults.has(entry.key)) : [];
      if (ran.length > 0) {
        const failed = entries.findIndex((entry) => tourResults.get(entry.key)?.passed === false);
        list.append(failed !== -1
          ? el('li', `Failed at step ${failed + 1}: ${describe(entries[failed].step).title}`, 'outcome failed')
          : el('li', ran.length === entries.length ? `All ${entries.length} steps passed` : `${ran.length} of ${entries.length} steps passed so far`, 'outcome'));
      }
      // At the top, so no number of open steps pushes it out of view.
      const runAll = runBranchButton(doc, branch, { named: false });
      if (runAll) {
        const item = el('li', '', 'branch-run');
        item.append(runAll);
        list.append(item);
      }
      list.append(el('li', 'Workflows', 'caption'));
      for (const workflow of workflowsOn(doc, branch)) {
        list.append(workflowItem(workflow));
        if (branch !== tourBranch || !isOpen(workflow)) continue;
        for (const [index, entry] of entries.entries()) {
          if (entry.workflow === workflow) list.append(stepItem(doc, entries, index, ops));
        }
      }
    }
    nav.append(list);
  };

  /** The workflow a walk starts with: the first, on the branch being walked, that has steps. */
  const startingWorkflow = (doc) => workflowsOf(doc).find((workflow) => (workflow.steps ?? []).length > 0);

  /**
   * The button that runs a list of workflows — a branch, or a scenario without
   * branches — and lays it out as one page. Sixteen presses of Next is
   * sometimes fifteen too many: this runs the same requests, in the same order.
   * It names the branch, except in the list down the side, where the branch's
   * name is just above it. A list of one workflow has none:
   * the workflow's own button does the same.
   */
  const runBranchButton = (doc, branch, { named = true } = {}) => {
    const workflows = workflowsOn(doc, branch);
    if (workflows.length < 2) return null;
    const done = branch === tourBranch && workflows.every((workflow) =>
      (workflow.steps ?? []).every((step) => tourResults.has(`${workflow.workflowId}/${step.stepId}`)));
    const where = isBranched(doc) && named ? ` in ${BRANCH_PHRASES[branch]}` : '';
    // Once all of it has run, there's nothing left for it to do.
    if (done) return null;
    const button = el('button', `Run all workflows${where}`, 'run-all');
    button.onclick = async () => {
      button.disabled = true;
      await runBranch(doc, branch, (saying) => { button.textContent = saying; });
      renderList();
      await renderStage();
    };
    return button;
  };

  /** One step in the list down the side: its number, title, who it's between and how it travels. */
  const stepItem = (doc, entries, index, ops) => {
    const entry = entries[index];
    const item = el('li');
    const button = el('button', '', 'op step');
    const result = tourResults.get(entry.key);
    // A call to the mock's own routes registers a stub: setup, not the flow.
    const stub = isStub(doc, entry.step);
    const via = stub ? 'stub' : transportOf(entry.step);
    const tag = el('span', stub ? 'Stub' : TRANSPORT_TAGS[via], `via via-${via}`);
    tag.title = { http: 'An HTTP call', event: 'An event, heard on the event stream', workflow: 'Several steps, run as one: another workflow', stub: 'Registers a stub: the mock answers for a part this scenario doesn\'t run' }[via];
    if (stub) button.classList.add('stub');
    const title = el('span', describe(entry.step).title, 'title');
    const between = betweenLine(doc, entry.step);
    if (between) title.append(between);
    button.append(
      // Its number, as the step's heading has it; once it has run, marked
      // passed or failed.
      el('span', `${String(index + 1).padStart(2, '0')}${result ? (result.passed ? ' ✓' : ' ✗') : ''}`,
        result ? (result.passed ? 'n run' : 'n failed') : 'n'),
      title,
      ...[gapTag(entry.step)].filter(Boolean),
      tag
    );
    if (tourStep === index) button.classList.add('here');
    button.onclick = () => {
      tourStep = index;
      // On the whole page, a step is a place on it to go to.
      if (tourWhole) {
        renderList();
        for (const other of stage.querySelectorAll(':scope > .panel.here')) other.classList.remove('here');
        const panel = stage.querySelector(`#tour-step-${index}`);
        panel?.classList.add('here');
        panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      renderList();
      renderStage();
    };
    item.append(button);
    return item;
  };

  /** A branched scenario's other situations, each a button to go straight to it, with what it's about. */
  const situationsList = (doc, heading) => {
    const list = el('ul', '', 'situations');
    for (const workflow of workflowsOn(doc, 'other')) {
      const item = el('li');
      const go = el('button', `${sectionOf(workflow)} · ${(workflow.steps ?? []).length} steps`, 'section-link');
      go.onclick = async () => {
        go.disabled = true;
        await goToWorkflow(doc, workflow, (saying) => { go.textContent = saying; });
      };
      item.append(go);
      const about = String(workflow.description ?? '').trim().split('\n')[0];
      if (about && !about.startsWith('- ')) item.append(el('span', about, 'about'));
      list.append(item);
    }
    return [el('p', heading, 'note'), list, runBranchButton(doc, 'other')].filter(Boolean);
  };

  /** A tour's opening panel. */
  const tourIntro = (doc) => {
    const panel = el('div', '', 'panel');
    panel.append(el('h2', doc.content.info?.title ?? 'Start at step one'));
    panel.append(...introOf(doc));
    const starting = startingWorkflow(doc);
    if (!starting) return panel;
    // What the list down the side holds, said once.
    panel.append(el('p', isBranched(doc)
      ? 'This scenario is in two branches: the main path, and other situations. Each branch is a set of '
        + 'workflows (Arazzo workflows), and each workflow a set of steps. Go through the steps one at a time, '
        + 'or run a whole workflow or branch at once.'
      : 'This scenario is a set of workflows (Arazzo workflows), and each workflow a set of steps. Go through '
        + 'the steps one at a time, or run a whole workflow, or all of it, at once.', 'note'));
    // The workflow to start with, picked in the list too, or all of it at once.
    const pair = el('div', '', 'row');
    const begin = el('button', `Start with ${sectionOf(starting)} · ${starting.steps.length} steps`, 'primary');
    begin.onclick = () => goToWorkflow(doc, starting);
    pair.append(...[begin, runBranchButton(doc, tourBranch)].filter(Boolean));
    panel.append(pair);
    if (isBranched(doc)) panel.append(...situationsList(doc, 'Or go straight to another situation:'));
    return panel;
  };

  /** The contracts a step's move, ruleset or composition is declared in, linked. */
  const citedLine = (op) => {
    const cited = [
      op?.action && { name: `${op.action.object} lifecycle`, path: op.action.doc },
      op?.ruleset && { name: op.ruleset.name, path: op.ruleset.doc },
      op?.composition && { name: op.composition.name, path: op.composition.doc },
    ].filter((entry) => entry && entry.path);
    if (cited.length === 0) return null;
    const line = el('p', '', 'cited');
    for (const [index, entry] of cited.entries()) {
      if (index > 0) line.append(el('span', '  ·  '));
      if (entry.name) line.append(el('code', entry.name), el('span', ' — '));
      if (sources[entry.path]) {
        const link = el('a', entry.path);
        link.href = sources[entry.path];
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        line.append(link);
      } else {
        line.append(el('span', entry.path));
      }
    }
    return line;
  };

  /**
   * Key points as a list, where each backticked name the page can find in the
   * step's operation carries its declaration underneath: hovering shows the
   * lines, and the file is a link inside them. Shared by every tour.
   */
  const noticeList = (points, op) => {
    const list = el('ul');
    for (const line of points) {
      const item = el('li');
      for (const [index, part] of line.split('`').entries()) {
        if (part === '') continue;
        if (index % 2 === 0) { item.append(el('span', part)); continue; }
        // A step with no operation of the set's own — one of the mock's
        // controls — still names things declared in it.
        const found = locate(part, op ?? {});
        if (!found) { item.append(el('code', part)); continue; }
        const chipped = el('span', '', 'ref');
        const chip = el('code', part);
        // Reachable without a mouse, and on a touch screen, where there is no
        // hover at all and focus is the only thing a tap can produce.
        chip.tabIndex = 0;
        const card = el('span', '', 'card');
        if (found.yaml) card.append(el('pre', found.yaml, 'excerpt'));
        for (const where of found.paths ?? [found.path]) card.append(openLink(where));
        chipped.append(chip, card);
        item.append(chipped);
      }
      list.append(item);
    }
    return list;
  };

  /**
   * One step of a tour: what it sends, which schemas say so, what came back, and
   * what to notice — the last two once it has run. Executing runs the tour on to
   * this step, on the same server as the steps before it.
   */
  const tourStepPanel = (doc, entries, index, { live = true } = {}) => {
    const entry = entries[index];
    const { step } = entry;
    const { title, points } = describe(step);
    const { op, ref } = operationFor(step);
    const result = tourResults.get(entry.key);
    // A step someone else plays, such as a component a person uses: what it
    // sends is theirs, shown once they've sent it.
    const played = transportOf(step) === 'http' && Boolean(actors?.[step['x-actors']?.[0]]);
    // An event someone else plays receives, such as a component: it hears it
    // as it arrives, with nothing for the reader to do.
    const heardByThem = step.action === 'receive' && (step['x-actors'] ?? []).slice(1).some((id) => actors?.[id]);
    const sending = result?.request ?? (played ? null : runnerFor(doc).preview(entry.workflow.workflowId, step));
    const panel = el('div', '', 'panel');
    panel.id = `tour-step-${index}`;

    // A step that sends or receives a message (Arazzo 1.1) is an event's, not an HTTP call's.
    const messaging = transportOf(step) === 'event';
    // A step that runs another workflow has no one kind: its steps each have theirs.
    const group = step.workflowId !== undefined ? null : messaging ? GROUPS.find((candidate) => candidate.holds('message'))
      : op ? GROUPS.find((candidate) => candidate.holds(op.kind)) : GROUPS.find((candidate) => candidate.id === 'control');
    panel.append(el('p', `Workflow · ${sectionOf(entry.workflow)}`, 'sectionline'));
    // The workflow's introduction, on its first step when a step at a time; the
    // whole tour shows it under the workflow's heading instead.
    if (live && entry.workflow !== entries[index - 1]?.workflow) panel.append(...sectionIntroOf(entry.workflow));
    if (group) {
      const kind = el('p', group.title, 'kindline');
      const gap = gapTag(step);
      if (gap) kind.append(gap);
      panel.append(kind);
    }
    const acting = actorLine(doc, step['x-actors'], isStub(doc, step) ? { label: 'Stub for' } : {});
    if (acting) panel.append(acting);
    panel.append(el('h2', `${String(index + 1).padStart(2, '0')} · ${title}`));
    panel.append(el('p', step.workflowId !== undefined ? `Runs ${workflowFor(doc, step.workflowId).workflow?.summary ?? step.workflowId}`
      : messaging ? `${step.action === 'send' ? 'Send' : 'Receive'} ${sending?.message ?? sending?.channel ?? step.channelPath ?? step.operationId}`
      : sending ? `${sending.method} ${asWritten(sending.url)}` : ref ? `${ref.method} ${asWritten(ref.path)}` : step.operationId, 'path'));
    const reference = op && !messaging ? apiReferenceHref(op) : null;
    if (reference) {
      const link = el('a', 'See it in the API reference', 'reference');
      link.href = reference;
      panel.lastChild.append(link);
    }
    const shown = headersWorthShowing(sending?.headers);
    if (shown.length > 0) panel.append(el('p', shown.join('   ·   '), 'cited'));
    const cited = citedLine(op);
    if (cited) panel.append(cited);

    if (sending?.multipart && op) {
      // A body that is not JSON, shown as the parts it is actually made of.
      const declared = op.operation.requestBody.content['multipart/form-data'].schema;
      panel.append(shapeLine('multipart/form-data', op.doc.relativePath, 'shape', flattened(deref(declared, op.doc), op.doc)));
      const listing = el('pre', '', 'parts');
      listing.append(document.createTextNode(Object.entries(sending.body ?? {}).map(([name, value]) => (value && typeof value === 'object'
        ? `${name.padEnd(16)}${value.fileName}  ·  ${value.contentType}  ·  ${new TextEncoder().encode(String(value.content ?? '')).length} bytes`
        : `${name.padEnd(16)}${value}`)).join('\n')));
      panel.append(listing);
    } else if (sending?.body !== undefined && sending.body !== null) {
      const field = el('label', '', 'field');
      const requestRef = op?.operation?.requestBody?.content?.['application/json']?.schema?.$ref;
      const requestShape = typeof requestRef === 'string' ? requestRef.split('/').pop() : null;
      if (requestShape && op?.doc?.relativePath) {
        field.append(shapeLine(requestShape, op.doc.relativePath, 'shape',
          flattened(op.doc.content?.components?.schemas?.[requestShape], op.doc)));
      }
      // The body is fixed: the step is about what the server does with it.
      const box = el('textarea');
      box.value = JSON.stringify(sending.body, null, 2);
      box.readOnly = true;
      box.className = 'fixed';
      field.append(box);
      panel.append(field);
    }

    // Once it has run, what it answered shows below; there's nothing left to press.
    const send = el('button', result && !result.passed ? 'Try again' : 'Execute', 'primary');
    // A step someone else plays: what they're to do, in place of a button, and
    // the run waiting for them once the steps before it have run.
    const ready = entries.slice(0, index).every((other) => tourResults.get(other.key)?.passed);
    if (live && (played || heardByThem) && !result) {
      if (played) {
        const yours = el('div', '', 'yours');
        yours.append(el('p', 'In the component above:', 'yours-title'), noticeList(points, op));
        panel.append(yours);
      }
      if (ready && !runningOn && waitingAt !== entry.key) {
        waitingAt = entry.key;
        onRun?.(false);
        runTo(doc, index).then(async () => {
          waitingAt = null;
          // Done, and nothing to look at that the next step won't show: on to it.
          if (tourResults.get(entry.key)?.passed && index < entries.length - 1 && tourStep === index) tourStep = index + 1;
          renderList();
          await renderStage();
        });
      } else if (!ready) {
        const earlier = el('button', 'Run the steps before it', 'primary');
        earlier.onclick = async () => {
          earlier.disabled = true;
          onRun?.(false);
          await runTo(doc, index - 1);
          renderList();
          await renderStage();
        };
        panel.append(earlier);
      }
    } else if (played && result) {
      // What it sent, as it sent it.
      const sent = el('pre', '');
      sent.append(el('span', 'Sent', 'label'), document.createTextNode(JSON.stringify(result.request?.body ?? null, null, 2)));
      panel.append(sent);
    } else if (live && !result?.passed) panel.append(send);

    if (step.workflowId !== undefined) {
      const { workflow, doc: home } = workflowFor(doc, step.workflowId);
      const ops = scenarioOperations();
      const list = el('ol', '', 'inner');
      // Each by its title and how it travels. The step that runs them has the
      // number and the result; its checks name an inner step that failed.
      for (const inner of workflow?.steps ?? []) {
        const item = el('li', describe(inner).title);
        const via = isStub(home, inner) ? 'stub' : transportOf(inner);
        item.append(el('span', via === 'stub' ? 'Stub' : TRANSPORT_TAGS[via], `via via-${via} tag`));
        list.append(item);
      }
      panel.append(list);
    } else if (result && !result.response && step.action !== 'send') {
      // A message received: the event, as it arrived.
      const heard = el('pre', '', result.passed ? '' : 'bad');
      heard.append(el('span', result.message ? 'Received' : 'Nothing received', 'label'),
        document.createTextNode(result.message ? JSON.stringify(result.message.payload, null, 2) : ''));
      panel.append(heard);
    }

    if (result?.response) {
      const named = op ? responseShape(op, result.response.status) : null;
      if (named) panel.append(shapeLine(named.name, named.path, 'shape', named.node));
      const answer = el('pre', '', result.response.status >= 400 ? 'bad' : '');
      // The response headers the step checks, which are what it is about —
      // Idempotent-Replayed on a retry, say.
      const checked = [...new Set((step.successCriteria ?? [])
        .flatMap((criterion) => [...String(criterion.condition).matchAll(/\$response\.header\.([A-Za-z0-9-]+)/g)].map((m) => m[1])))];
      const headerLines = checked.map((name) => `${name}: ${result.response.headers?.[name.toLowerCase()] ?? '(not sent)'}\n`).join('');
      answer.append(el('span', `${result.response.status} ${result.response.statusText ?? ''}`.trim(), 'label'),
        document.createTextNode(headerLines + (headerLines ? '\n' : '') + JSON.stringify(result.response.body, null, 2)));
      panel.append(answer);
    }

    if (result) {
      // A step's checks are shown when one fails; a step that did what it says
      // has nothing to add to its answer.
      if (!result.passed) {
        const checks = el('ul', '', 'checks');
        for (const check of result.checks) checks.append(el('li', `${check.passed ? '✓' : '✗'} ${check.condition}`, check.passed ? 'passed' : 'failed'));
        panel.append(checks);
      }
      if (points.length > 0) {
        const watch = el('div', '', 'watch');
        watch.append(el('p', 'What to notice', 'watch-title'), noticeList(points, op));
        panel.append(watch);
      }
    }

    send.onclick = async () => {
      send.disabled = true;
      send.textContent = 'Working…';
      // A failed step is tried again on fresh data, from the start: the run
      // cannot step back, and the steps before it are what it acts on.
      if (result && !result.passed) { await restart(); reset(); tourStep = index; }
      onRun?.(false);
      await runTo(doc, index);
      renderList();
      await renderStage();
    };

    if (!live) return panel;
    const pager = el('div', '', 'pager');
    if (index > 0) {
      const back = el('button', `← ${describe(entries[index - 1].step).title}`, 'step-back');
      back.onclick = () => { tourStep = index - 1; renderList(); renderStage(); };
      pager.append(back);
    }
    if (index < entries.length - 1) {
      const next = el('button', `Next — ${describe(entries[index + 1].step).title}`, 'primary next-step');
      next.onclick = () => { tourStep = index + 1; renderList(); renderStage(); };
      // Going on needs this step to have run.
      next.hidden = !result?.passed;
      pager.append(next);
    } else if (isBranched(doc) && tourBranch === 'main') {
      // The end of the main path offers the other situations, rather than stopping.
      const end = el('div', '', 'branch-end');
      end.append(el('p', "That's the main path.", 'to-come'), ...situationsList(doc, 'Other situations:'));
      end.hidden = !result?.passed;
      pager.append(end);
    } else {
      const end = el('p', isBranched(doc) ? "That's every situation." : 'That is the whole walk.', 'to-come');
      end.hidden = !result?.passed;
      pager.append(end);
    }
    panel.append(pager);
    // The rest at once: this workflow, or its whole branch.
    const runs = el('div', '', 'runs');
    const steps = entry.workflow.steps ?? [];
    const done = steps.every((other) => tourResults.has(`${entry.workflow.workflowId}/${other.stepId}`));
    const runThis = done ? null : el('button', `Run this workflow · ${steps.length} steps`, 'run-all');
    if (runThis) runThis.onclick = async () => {
      runThis.disabled = true;
      await runWorkflow(doc, entry.workflow, (saying) => { runThis.textContent = saying; });
    };
    runs.append(...[runThis, runBranchButton(doc, tourBranch)].filter(Boolean));
    if (runs.children.length > 0) panel.append(runs);
    return panel;
  };

  /** A tour's opening, the step in view, or all of it at once. */
  const renderTourStage = (stage, doc) => {
    const entries = scenarioSteps(doc);
    if (tourWhole) {
      // Every step at once, each showing what it answered. Same panels as one
      // step at a time, with nothing left to press.
      const panel = el('div', '', 'panel');
      panel.append(el('h2', doc.content.info?.title ?? doc.relativePath));
      panel.append(...introOf(doc));
      const again = el('button', 'One step at a time', 'primary');
      again.onclick = () => { tourWhole = false; tourStep = 0; renderList(); renderStage(); };
      panel.append(again);
      stage.append(panel);
      for (const [index, entry] of entries.entries()) {
        if (!tourResults.has(entry.key)) continue;
        if (entry.workflow !== entries[index - 1]?.workflow) {
          const heading = el('h2', '', 'section-heading');
          heading.append(el('span', 'Workflow', 'kicker'), sectionOf(entry.workflow));
          heading.id = `tour-section-${entry.workflow.workflowId}`;
          stage.append(heading);
          for (const part of sectionIntroOf(entry.workflow)) stage.append(part);
        }
        const panel = tourStepPanel(doc, entries, index, { live: false });
        if (tourStep === index) panel.classList.add('here');
        // Picking a step here picks it in the list too, brought into view.
        // Not when the click is on something of its own, or ends a selection of text.
        panel.addEventListener('click', (event) => {
          if (event.target.closest('a, button, input, textarea, select, summary, label')) return;
          if (!window.getSelection()?.isCollapsed) return;
          tourStep = index;
          for (const other of stage.querySelectorAll('.panel.here')) other.classList.remove('here');
          panel.classList.add('here');
          renderList();
          requestAnimationFrame(() => list.querySelector('.op.step.here')?.scrollIntoView({ block: 'nearest' }));
        });
        stage.append(panel);
      }
      return;
    }
    stage.append(tourStep === null || !entries[tourStep] ? tourIntro(doc) : tourStepPanel(doc, entries, tourStep));
  };

  const renderList = () => {
    // Kept across the rebuild, so the list does not jump back to the top.
    const scrolled = list.scrollTop;
    list.replaceChildren();
    requestAnimationFrame(() => { list.scrollTop = scrolled; });
    if (header) list.append(...[header()].flat().filter(Boolean));
    renderTourNav(list, doc);
  };

  /**
   * `ApplicationCreate — domains/intake/intake-openapi.yaml`, which opens.
   *
   * The link alone cost a tab, a round trip and your place in the walk, to
   * read four lines. Those four lines are already in the artifact, so the
   * declaration opens in place and the link stays inside it for anyone who
   * wants the whole file.
   */
  const shapeLine = (name, path, className, node) => {
    const box = el('details', '', className);
    const head = el('summary');
    head.append(el('code', name), el('span', ' — '), el('span', path));
    box.append(head);

    if (node?.schema) {
      // Named, so the excerpt is a thing rather than a fragment: `properties:`
      // on its own line reads like something torn out of a file, and leaves
      // the summary above doing work the snippet should do itself.
      const yaml = el('pre', '', 'excerpt');
      const body = asYaml(essential({ [name]: node.schema })).replace(/^\n/, '');
      // And said plainly where this is not what the file looks like. The
      // link is one line below; a snippet that quietly disagrees with it
      // would be found out immediately.
      yaml.append(document.createTextNode(
        node.folded ? `# allOf folded in, for reading\n${body}` : body
      ));
      box.append(yaml);
    }
    // The summary above already names the file, so without somewhere to send
    // a reader there is nothing to add.
    if (sources[path]) box.append(openLink(path));
    return box;
  };

  /** A link to the whole file, where it's in a repository. */
  const openLink = (path) => {
    if (!sources[path]) return el('span', path, 'whole');
    const link = el('a', `open ${path}`, 'whole');
    link.href = sources[path];
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };

  const renderStage = async () => {
    stage.replaceChildren();
    renderTourStage(stage, doc);
  };

  /** Forget the run, as a new mock does, and draw the walkthrough again. */
  const reset = () => {
    resetTour();
    renderList();
    renderStage();
  };

  renderList();
  renderStage();
  return { reset, close: resetTour };
}
